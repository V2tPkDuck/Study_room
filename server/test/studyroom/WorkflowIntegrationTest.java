package studyroom;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.*;
import org.springframework.context.annotation.*;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.*;
import studyroom.booking.FulfillmentService;
import studyroom.platform.Store;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import studyroom.booking.BookingRequests;
import studyroom.credit.CreditRequests;
import studyroom.feedback.FeedbackRequests;
import studyroom.resource.ResourceRequests;
/**
 * 8 组关键验收：身份边界、预约冲突、时间规则、签到签退、待核查、
 * 违约黑名单、投诉评价、并发唯一性。
 */
@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:tests;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
    "app.scheduling-enabled=false", "app.seed=false"
})
@AutoConfigureMockMvc
@Import(WorkflowIntegrationTest.TimeConfig.class)
class WorkflowIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired Store db;
    @Autowired PasswordEncoder passwords;
    @Autowired FulfillmentService fulfillment;
    @Autowired MutableClock clock;

    long alice, bob, room, s1, s2, s3, s4;
    final LocalDateTime now = LocalDateTime.of(2026, 10, 29, 9, 0);

    @TestConfiguration
    static class TimeConfig {
        @Bean @Primary MutableClock testClock() { return new MutableClock(); }
    }

    static class MutableClock extends Clock {
        final AtomicReference<Instant> instant = new AtomicReference<>(Instant.parse("2026-10-29T01:00:00Z"));
        void set(LocalDateTime date) { instant.set(date.atZone(getZone()).toInstant()); }
        public ZoneId getZone() { return ZoneId.of("Asia/Shanghai"); }
        public Clock withZone(ZoneId zone) { return Clock.fixed(instant(), zone); }
        public Instant instant() { return instant.get(); }
    }

    @BeforeEach
    void setup() {
        clock.set(now);
        for (String table : List.of("blacklist_records", "audit_logs", "reviews", "complaints",
                "violations", "reservations", "seats", "rooms", "app_users")) {
            db.update("DELETE FROM " + table);
        }
        db.update("DELETE FROM reservation_policy");
        db.update("INSERT INTO reservation_policy VALUES(1,7,4,15,15,3,2,7)");
        if (db.count("SELECT COUNT(*) FROM booking_mutex") == 0) {
            db.update("INSERT INTO booking_mutex(id) VALUES(1)");
        }

        String hash = passwords.encode("Password123!");
        alice = createUser("alice", "STUDENT", hash);
        bob = createUser("bobby", "STUDENT", hash);
        createUser("admin", "ADMIN", hash);

        room = db.insert("INSERT INTO rooms(name,building,floor_no,open_time,close_time,description,enabled) "
            + "VALUES('测试阅览室','图书馆',2,'07:00','23:00','test',TRUE)");
        s1 = seat("01");
        s2 = seat("02");
        s3 = seat("03");
        s4 = seat("04");
    }

    long createUser(String name, String role, String hash) {
        return db.insert("INSERT INTO app_users(username,display_name,password_hash,role,enabled,created_at) "
            + "VALUES(?,?,?, ?,TRUE,?)", name, name, hash, role, now);
    }

    long seat(String code) {
        return db.insert("INSERT INTO seats(room_id,code,has_power,enabled) "
            + "VALUES(?,?,TRUE,TRUE)", room, code);
    }

    ResultActions postAs(String path, Object data, String who) throws Exception {
        return mvc.perform(post("/api" + path)
            .with(user(who).roles(who.equals("admin") ? "ADMIN" : "STUDENT"))
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(data)));
    }

    ResultActions putAs(String path, Object data, String who) throws Exception {
        return mvc.perform(put("/api" + path)
            .with(user(who).roles(who.equals("admin") ? "ADMIN" : "STUDENT"))
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(data)));
    }

    ResultActions getAs(String path, String who) throws Exception {
        return mvc.perform(get("/api" + path)
            .with(user(who).roles(who.equals("admin") ? "ADMIN" : "STUDENT")));
    }

    long book(String who, long seatId, LocalDateTime start, LocalDateTime end) throws Exception {
        var result = postAs("/reservations", new BookingRequests.Booking(seatId, start, end), who)
            .andExpect(status().isCreated()).andReturn();
        return json.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    @Test
    void publicEndpointsAndRoleBoundary() throws Exception {
        mvc.perform(get("/api/health")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UP"));
        mvc.perform(get("/api/rooms")).andExpect(status().isUnauthorized());
        getAs("/admin/users", "alice").andExpect(status().isForbidden());
        mvc.perform(post("/api/reservations")).andExpect(status().isForbidden());
    }

    @Test
    void realLoginPersistsSessionAndLogoutClearsIt() throws Exception {
        var login = mvc.perform(post("/api/auth/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"alice\",\"password\":\"Password123!\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.password_hash").doesNotExist())
            .andReturn();
        var session = (MockHttpSession) login.getRequest().getSession(false);
        mvc.perform(get("/api/auth/me").session(session)).andExpect(jsonPath("$.username").value("alice"));
        mvc.perform(post("/api/auth/logout").session(session).with(csrf())).andExpect(status().isNoContent());
        assertThat(session.isInvalid()).isTrue();
    }

    @Test
    void seatAndUserOverlapAreRejectedButAdjacentSlotsWork() throws Exception {
        book("alice", s1, now.plusMinutes(5), now.plusHours(1));
        postAs("/reservations", new BookingRequests.Booking(s1, now.plusMinutes(30), now.plusHours(2)), "bobby")
            .andExpect(status().isConflict());
        postAs("/reservations", new BookingRequests.Booking(s2, now.plusMinutes(30), now.plusHours(2)), "alice")
            .andExpect(status().isConflict());
        book("bobby", s1, now.plusHours(1), now.plusHours(2));
    }

    @Test
    void timeRulesAndPerUserActiveLimit() throws Exception {
        for (var input : List.of(
            new BookingRequests.Booking(s1, now.minusHours(1), now),
            new BookingRequests.Booking(s1, now.plusMinutes(1), now.plusMinutes(10)),
            new BookingRequests.Booking(s1, now.plusMinutes(1), now.plusHours(5)),
            new BookingRequests.Booking(s1, now.plusDays(8), now.plusDays(8).plusHours(1)),
            new BookingRequests.Booking(s1, now.withHour(22), now.plusDays(1).withHour(8)),
            new BookingRequests.Booking(s1, now.plusDays(1).withHour(6), now.plusDays(1).withHour(7)))) {
            postAs("/reservations", input, "alice").andExpect(status().isBadRequest());
        }
        db.update("UPDATE seats SET enabled=FALSE WHERE id=?", s1);
        postAs("/reservations", new BookingRequests.Booking(s1, now.plusMinutes(5), now.plusHours(1)), "alice")
            .andExpect(status().isConflict());

        db.update("UPDATE seats SET enabled=TRUE WHERE id=?", s1);
        book("alice", s1, now.plusHours(1), now.plusHours(2));
        book("alice", s2, now.plusHours(2), now.plusHours(3));
        book("alice", s3, now.plusHours(3), now.plusHours(4));
        postAs("/reservations", new BookingRequests.Booking(s4, now.plusHours(4), now.plusHours(5)), "alice")
            .andExpect(status().isConflict());
    }

    /**
     * TC-09-01：停用座位在座位查询中返回“维护中”且不可预约，重新启用后回到“空闲”。
     *
     * <p>这是学生端“停用”文案的输入契约：后端继续返回“维护中”，由前端做展示映射
     * （接口字段是否改名待 Q-08）。
     */
    @Test
    void disabledSeatIsReportedAsMaintenanceAndNotBookable() throws Exception {
        assertThat(seatState(s1).path("state").asText()).isEqualTo("空闲");
        assertThat(seatState(s1).path("bookable").asBoolean()).isTrue();

        db.update("UPDATE seats SET enabled=FALSE WHERE id=?", s1);
        var disabled = seatState(s1);
        assertThat(disabled.path("state").asText()).isEqualTo("维护中");
        assertThat(disabled.path("bookable").asBoolean()).isFalse();

        db.update("UPDATE seats SET enabled=TRUE WHERE id=?", s1);
        assertThat(seatState(s1).path("state").asText()).isEqualTo("空闲");
    }

    private JsonNode seatState(long seatId) throws Exception {
        String body = getAs("/rooms/" + room + "/seats?start=" + now.plusHours(1) + "&end=" + now.plusHours(2), "alice")
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        for (JsonNode node : json.readTree(body)) {
            if (node.path("id").asLong() == seatId) return node;
        }
        throw new AssertionError("座位未在查询结果中: " + seatId);
    }

    /**
     * TC-09-02：座位页展示契约——接口的“维护中”显示为“停用”，图例与说明同步；
     * 当前已签到且未到期的座位用 occupied 字段实时标为“使用中”。
     *
     * <p>前端没有构建步骤，这里直接校验静态资源中的映射与文案，防止文案回退到“维护中”。
     */
    @Test
    void seatPageCopyShowsDisabledInsteadOfMaintenance() throws Exception {
        Path asset = Path.of("resources/static/booking.js");
        assertThat(asset).exists();
        String js = Files.readString(asset, StandardCharsets.UTF_8);
        assertThat(js).contains("'维护中': '停用'");
        assertThat(js).contains("seatStateName(s.state)");
        assertThat(js).contains("<i class=\"disabled\"></i>停用");
        assertThat(js).contains("不是临时维修");
        assertThat(js).doesNotContain("<i class=\"disabled\"></i>维护中");
        assertThat(js).contains("Number(s.occupied) > 0");
        assertThat(js).contains("inUseNow ? 'inuse'");
        assertThat(js).contains("黄色“使用中”表示此刻正在使用");
    }

    @Test
    void bookingWindowIsSevenDatesIncludingToday() throws Exception {
        // 今天 10-29：第 7 天是 11-04，第 8 天是 11-05
        book("alice", s1, now.plusDays(6).withHour(14), now.plusDays(6).withHour(15));
        postAs("/reservations", new BookingRequests.Booking(s2,
                now.plusDays(7).withHour(14), now.plusDays(7).withHour(15)), "alice")
            .andExpect(status().isBadRequest());
    }

    @Test
    void cancelCheckInAndCheckOutFollowTheStateMachine() throws Exception {
        long id = book("alice", s1, now.plusMinutes(5), now.plusHours(1));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());
        clock.set(now.plusMinutes(40));
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isOk());
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status")).isEqualTo("COMPLETED");

        long second = book("alice", s2, now.plusHours(2), now.plusHours(3));
        postAs("/reservations/" + second + "/cancel", Map.of(), "alice").andExpect(status().isOk());
        postAs("/reservations/" + second + "/cancel", Map.of(), "alice").andExpect(status().isConflict());
        book("bobby", s2, now.plusHours(2), now.plusHours(3));

        long early = book("alice", s1, now.plusHours(4), now.plusHours(5));
        postAs("/reservations/" + early + "/check-in", Map.of(), "alice").andExpect(status().isConflict());
        clock.set(now.plusHours(4).plusMinutes(16));
        postAs("/reservations/" + early + "/check-in", Map.of(), "alice").andExpect(status().isConflict());
    }

    @Test
    void checkOutShortlyBeforeTheEndRecordsTheRealTime() throws Exception {
        long id = book("alice", s1, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusMinutes(60));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());

        clock.set(now.plusMinutes(115)); // 结束（11:00）前 5 分钟
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isOk());

        var row = db.one("SELECT status,check_out_at FROM reservations WHERE id=?", id);
        assertThat(row.get("status")).isEqualTo("COMPLETED");
        assertThat(Store.time(row, "check_out_at")).isEqualTo(now.plusMinutes(115));
        assertThat(db.count("SELECT COUNT(*) FROM violations WHERE reservation_id=?", id)).isZero();
    }

    @Test
    void checkOutAfterTheEndIsRejected() throws Exception {
        long id = book("alice", s2, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusMinutes(60));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());

        clock.set(now.plusMinutes(125)); // 结束（11:00）5 分钟后
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isConflict());
        // 没有晚签退这个说法，这一单留给巡检收尾
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status")).isEqualTo("CHECKED_IN");
    }

    @Test
    void sweepLeavesAReservationAloneBeforeTheEnd() throws Exception {
        long id = book("alice", s3, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusMinutes(60));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());

        clock.set(now.plusMinutes(115));
        assertThat(fulfillment.sweep()).isZero();
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status")).isEqualTo("CHECKED_IN");
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isOk());
    }

    @Test
    void sweepCompletesTheReservationAtTheEndTime() throws Exception {
        long id = book("alice", s4, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusMinutes(60));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());

        clock.set(now.plusMinutes(120)); // 正好 11:00
        assertThat(fulfillment.sweep()).isEqualTo(1);

        var row = db.one("SELECT status,check_out_at FROM reservations WHERE id=?", id);
        assertThat(row.get("status")).isEqualTo("COMPLETED");
        assertThat(Store.time(row, "check_out_at")).isEqualTo(now.plusHours(2));
        assertThat(db.count("SELECT COUNT(*) FROM violations WHERE reservation_id=?", id)).isZero();
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isConflict());
    }

    @Test
    void noShowGoesToPendingThenAdminConfirmsExactlyOnce() throws Exception {
        long id = book("alice", s1, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusMinutes(75)); // 10:15，已超过 10:00 + 15 分钟宽限

        assertThat(fulfillment.sweep()).isEqualTo(1);
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status")).isEqualTo("PENDING");
        assertThat(db.count("SELECT COUNT(*) FROM violations WHERE reservation_id=?", id)).isZero();
        assertThat(fulfillment.sweep()).isZero();

        postAs("/admin/reservations/" + id + "/confirm-violation",
            new BookingRequests.Reason("管理员确认未签到"), "admin").andExpect(status().isOk());
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status")).isEqualTo("VIOLATED");
        assertThat(db.count("SELECT COUNT(*) FROM violations WHERE reservation_id=?", id)).isEqualTo(1);

        postAs("/admin/reservations/" + id + "/confirm-violation",
            new BookingRequests.Reason("重复确认"), "admin").andExpect(status().isConflict());
    }

    @Test
    void twoViolationsTriggerBlacklistAndReleaseRestoresBooking() throws Exception {
        long first = book("alice", s1, now.plusHours(1), now.plusHours(2));
        long second = book("alice", s2, now.plusHours(2), now.plusHours(3));

        postAs("/admin/violations", new BookingRequests.Violation(first, "第一次违约"), "admin").andExpect(status().isOk());
        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND active=TRUE", alice)).isZero();
        postAs("/admin/violations", new BookingRequests.Violation(second, "第二次违约"), "admin").andExpect(status().isOk());
        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND active=TRUE", alice)).isEqualTo(1);

        postAs("/reservations", new BookingRequests.Booking(s3, now.plusHours(3), now.plusHours(4)), "alice")
            .andExpect(status().isForbidden());

        postAs("/admin/users/" + alice + "/blacklist/release",
            new CreditRequests.Reason("申诉核实，提前解除"), "admin").andExpect(status().isOk());
        book("alice", s3, now.plusHours(3), now.plusHours(4));
    }

    @Test
    void revokingOneViolationLiftsTheAutomaticBlacklist() throws Exception {
        long first = book("alice", s1, now.plusHours(1), now.plusHours(2));
        long second = book("alice", s2, now.plusHours(2), now.plusHours(3));
        postAs("/admin/violations", new BookingRequests.Violation(first, "第一次违约"), "admin").andExpect(status().isOk());
        postAs("/admin/violations", new BookingRequests.Violation(second, "第二次违约"), "admin").andExpect(status().isOk());
        postAs("/reservations", new BookingRequests.Booking(s3, now.plusHours(3), now.plusHours(4)), "alice")
            .andExpect(status().isForbidden());

        long revoked = Store.id(db.one("SELECT id FROM violations WHERE reservation_id=?", second), "id");
        postAs("/admin/violations/" + revoked + "/revoke", new CreditRequests.Reason("核实为误记，撤销该条"), "admin")
            .andExpect(status().isOk());

        assertThat(db.count("SELECT COUNT(*) FROM violations WHERE user_id=? AND revoked=FALSE", alice)).isEqualTo(1);
        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND active=TRUE", alice)).isZero();
        assertThat(db.one("SELECT blacklist_until FROM app_users WHERE id=?", alice).get("blacklist_until")).isNull();
        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND release_reason LIKE '%自动解除%'", alice))
            .isEqualTo(1);
        assertThat(db.count("SELECT COUNT(*) FROM audit_logs WHERE action='REVOKE_VIOLATION'")).isEqualTo(1);
        book("alice", s3, now.plusHours(3), now.plusHours(4));
    }

    @Test
    void revokingBackToTheThresholdKeepsTheAutomaticBlacklist() throws Exception {
        // 先占满三个有效预约：达到阈值后账号会被限制，无法再新建
        long first = book("alice", s1, now.plusHours(1), now.plusHours(2));
        long second = book("alice", s2, now.plusHours(2), now.plusHours(3));
        long third = book("alice", s3, now.plusHours(3), now.plusHours(4));
        postAs("/admin/violations", new BookingRequests.Violation(first, "第一次违约"), "admin").andExpect(status().isOk());
        postAs("/admin/violations", new BookingRequests.Violation(second, "第二次违约"), "admin").andExpect(status().isOk());
        postAs("/admin/violations", new BookingRequests.Violation(third, "第三次违约"), "admin").andExpect(status().isOk());

        long revoked = Store.id(db.one("SELECT id FROM violations WHERE reservation_id=?", third), "id");
        postAs("/admin/violations/" + revoked + "/revoke", new CreditRequests.Reason("撤销一条"), "admin")
            .andExpect(status().isOk());

        // 3 - 1 = 2，仍然达到阈值，限制继续生效
        assertThat(db.count("SELECT COUNT(*) FROM violations WHERE user_id=? AND revoked=FALSE", alice)).isEqualTo(2);
        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND active=TRUE", alice)).isEqualTo(1);
        postAs("/reservations", new BookingRequests.Booking(s4, now.plusHours(4), now.plusHours(5)), "alice")
            .andExpect(status().isForbidden());
    }

    @Test
    void revokingDoesNotLiftAManualBlacklist() throws Exception {
        long first = book("alice", s1, now.plusHours(1), now.plusHours(2));
        long second = book("alice", s2, now.plusHours(2), now.plusHours(3));
        postAs("/admin/users/" + alice + "/blacklist", new CreditRequests.Blacklist(3, "恶意占座"), "admin")
            .andExpect(status().isOk());

        postAs("/admin/violations", new BookingRequests.Violation(first, "第一次违约"), "admin").andExpect(status().isOk());
        postAs("/admin/violations", new BookingRequests.Violation(second, "第二次违约"), "admin").andExpect(status().isOk());
        // 已有手工记录时阈值不再另开一条自动记录
        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND created_by='SYSTEM'", alice)).isZero();

        long revoked = Store.id(db.one("SELECT id FROM violations WHERE reservation_id=?", second), "id");
        postAs("/admin/violations/" + revoked + "/revoke", new CreditRequests.Reason("撤销一条"), "admin")
            .andExpect(status().isOk());

        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND active=TRUE", alice)).isEqualTo(1);
        postAs("/reservations", new BookingRequests.Booking(s3, now.plusHours(3), now.plusHours(4)), "alice")
            .andExpect(status().isForbidden());
    }

    @Test
    void theNextViolationTriggersTheBlacklistAgainAfterRevoke() throws Exception {
        long first = book("alice", s1, now.plusHours(1), now.plusHours(2));
        postAs("/admin/violations", new BookingRequests.Violation(first, "第一次违约"), "admin").andExpect(status().isOk());
        long second = book("alice", s2, now.plusHours(2), now.plusHours(3));
        postAs("/admin/violations", new BookingRequests.Violation(second, "第二次违约"), "admin").andExpect(status().isOk());

        long revoked = Store.id(db.one("SELECT id FROM violations WHERE reservation_id=?", second), "id");
        postAs("/admin/violations/" + revoked + "/revoke", new CreditRequests.Reason("撤销一条"), "admin")
            .andExpect(status().isOk());
        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND active=TRUE", alice)).isZero();

        long third = book("alice", s3, now.plusHours(3), now.plusHours(4));
        postAs("/admin/violations", new BookingRequests.Violation(third, "第三次违约"), "admin").andExpect(status().isOk());

        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND active=TRUE", alice)).isEqualTo(1);
        assertThat(db.count("SELECT COUNT(*) FROM blacklist_records WHERE user_id=? AND created_by='SYSTEM'", alice)).isEqualTo(2);
        postAs("/reservations", new BookingRequests.Booking(s4, now.plusHours(4), now.plusHours(5)), "alice")
            .andExpect(status().isForbidden());
    }

    @Test
    void complaintWithdrawReplyAndReviewWorkflow() throws Exception {
        long id = book("alice", s1, now.plusMinutes(5), now.plusHours(1));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());
        clock.set(now.plusMinutes(40));
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isOk());

        postAs("/reviews", new FeedbackRequests.Review(id, 5, "安静整洁"), "alice").andExpect(status().isCreated());
        postAs("/reviews", new FeedbackRequests.Review(id, 4, "重复评价"), "alice").andExpect(status().isConflict());

        var complaint = postAs("/complaints", new FeedbackRequests.Complaint(null, "空调反馈", "温度偏低"), "alice")
            .andExpect(status().isCreated()).andReturn();
        long cid = json.readTree(complaint.getResponse().getContentAsString()).get("id").asLong();
        postAs("/complaints/" + cid + "/withdraw", Map.of(), "alice").andExpect(status().isOk());
        assertThat(db.one("SELECT status FROM complaints WHERE id=?", cid).get("status")).isEqualTo("WITHDRAWN");
        postAs("/complaints/" + cid + "/withdraw", Map.of(), "alice").andExpect(status().isConflict());

        var second = postAs("/complaints", new FeedbackRequests.Complaint(id, "座位反馈", "桌面有灰"), "alice")
            .andExpect(status().isCreated()).andReturn();
        long cid2 = json.readTree(second.getResponse().getContentAsString()).get("id").asLong();
        putAs("/admin/complaints/" + cid2,
            new FeedbackRequests.Reply("RESOLVED", "已安排清洁", "PENDING"), "admin").andExpect(status().isOk());
        putAs("/admin/complaints/" + cid2,
            new FeedbackRequests.Reply("PROCESSING", "重复处理", "PENDING"), "admin").andExpect(status().isConflict());
        getAs("/complaints", "alice").andExpect(jsonPath("$[0].reply").value("已安排清洁"));
        getAs("/complaints", "bobby").andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void resourcesWithActiveBookingsCannotBeChangedAndOwnershipIsChecked() throws Exception {
        long id = book("alice", s1, now.plusMinutes(5), now.plusHours(1));
        putAs("/admin/seats/" + s1, new ResourceRequests.Seat(room, "01", true, false), "admin")
            .andExpect(status().isConflict());
        putAs("/admin/rooms/" + room, new ResourceRequests.Room("测试阅览室", "图书馆", 2, "08:00", "22:00", "test", false, true), "admin")
            .andExpect(status().isConflict());
        mvc.perform(delete("/api/admin/seats/" + s1).with(user("admin").roles("ADMIN")).with(csrf()))
            .andExpect(status().isConflict());

        postAs("/reservations/" + id + "/cancel", Map.of(), "bobby").andExpect(status().isForbidden());
        postAs("/complaints", new FeedbackRequests.Complaint(id, "越权关联", "测试"), "bobby").andExpect(status().isForbidden());
        postAs("/reviews", new FeedbackRequests.Review(id, 5, "越权评价"), "bobby").andExpect(status().isForbidden());
    }

    @Test
    void concurrentReservationsHaveOneWinner() throws Exception {
        var pool = Executors.newFixedThreadPool(2);
        var start = new CountDownLatch(1);
        try {
            List<Future<Integer>> futures = new ArrayList<>();
            for (String who : List.of("alice", "bobby")) {
                futures.add(pool.submit(() -> {
                    start.await();
                    return postAs("/reservations",
                        new BookingRequests.Booking(s1, now.plusMinutes(5), now.plusHours(1)), who)
                        .andReturn().getResponse().getStatus();
                }));
            }
            start.countDown();
            List<Integer> codes = new ArrayList<>();
            for (var future : futures) codes.add(future.get(15, TimeUnit.SECONDS));
            assertThat(codes).containsExactlyInAnyOrder(201, 409);
            assertThat(db.count("SELECT COUNT(*) FROM reservations")).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
    }

    // ---------- 补测：§4 未覆盖的状态机与资源边界 ----------

    /** FR-04：预约开始后不能取消。 */
    @Test
    void startedReservationCannotBeCancelled() throws Exception {
        long id = book("alice", s1, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusHours(1).plusMinutes(1));
        postAs("/reservations/" + id + "/cancel", Map.of(), "alice")
            .andExpect(status().isConflict());
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status"))
            .isEqualTo("BOOKED");
    }

    /** FR-06：未签到不能直接签退。 */
    @Test
    void checkOutWithoutCheckInIsRejected() throws Exception {
        long id = book("alice", s1, now.plusMinutes(5), now.plusHours(1));
        clock.set(now.plusMinutes(10));
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice")
            .andExpect(status().isConflict());
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status"))
            .isEqualTo("BOOKED");
    }

    /** FR-07：“我的预约”按日期过滤。 */
    @Test
    void reservationListFiltersByDate() throws Exception {
        book("alice", s1, now.plusHours(1), now.plusHours(2));
        book("alice", s2, now.plusDays(1).withHour(9), now.plusDays(1).withHour(10));

        String today = getAs("/reservations?date=2026-10-29", "alice").andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        String tomorrow = getAs("/reservations?date=2026-10-30", "alice").andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        String dayAfter = getAs("/reservations?date=2026-10-31", "alice").andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();

        assertThat(json.readTree(today).get("total").asLong()).isEqualTo(1);
        assertThat(json.readTree(tomorrow).get("total").asLong()).isEqualTo(1);
        assertThat(json.readTree(dayAfter).get("total").asLong()).isZero();
    }

    /** FR-12：有座位的自习室不能删除，空自习室可以删除。 */
    @Test
    void roomWithSeatsCannotBeDeletedButEmptyRoomCan() throws Exception {
        mvc.perform(delete("/api/admin/rooms/" + room)
                .with(user("admin").roles("ADMIN")).with(csrf()))
            .andExpect(status().isConflict());

        var created = postAs("/admin/rooms", new ResourceRequests.Room(
                "临时教室", "图书馆", 3, "08:00", "22:00", "临时", true, false), "admin")
            .andExpect(status().isCreated()).andReturn();
        long empty = json.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        mvc.perform(delete("/api/admin/rooms/" + empty)
                .with(user("admin").roles("ADMIN")).with(csrf()))
            .andExpect(status().isOk());
        assertThat(db.count("SELECT COUNT(*) FROM rooms WHERE id=?", empty)).isZero();
    }

    /** FR-16：待核查可以撤销为已取消，且不产生违约。 */
    @Test
    void pendingReviewCanBeDismissedWithoutViolation() throws Exception {
        long id = book("alice", s1, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusHours(1).plusMinutes(16));
        assertThat(fulfillment.sweep()).isEqualTo(1);
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status"))
            .isEqualTo("PENDING");

        postAs("/admin/reservations/" + id + "/dismiss-pending",
            new BookingRequests.Reason("误判，撤销待核查"), "admin").andExpect(status().isOk());

        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status"))
            .isEqualTo("CANCELLED");
        assertThat(db.count("SELECT COUNT(*) FROM violations WHERE reservation_id=?", id)).isZero();
        assertThat(db.count("SELECT COUNT(*) FROM audit_logs WHERE action='DISMISS_PENDING' AND target_id=?", id))
            .isEqualTo(1);

        postAs("/admin/reservations/" + id + "/dismiss-pending",
            new BookingRequests.Reason("重复撤销"), "admin").andExpect(status().isConflict());
    }

    /** FR-17：同一条违约不能重复撤销。 */
    @Test
    void revokingTheSameViolationTwiceIsRejected() throws Exception {
        long id = book("alice", s1, now.plusHours(1), now.plusHours(2));
        postAs("/admin/violations", new BookingRequests.Violation(id, "占座未到"), "admin")
            .andExpect(status().isOk());
        long violation = Store.id(db.one("SELECT id FROM violations WHERE reservation_id=?", id), "id");

        postAs("/admin/violations/" + violation + "/revoke",
            new CreditRequests.Reason("核实误记"), "admin").andExpect(status().isOk());
        postAs("/admin/violations/" + violation + "/revoke",
            new CreditRequests.Reason("重复撤销"), "admin").andExpect(status().isConflict());

        assertThat(db.count("SELECT COUNT(*) FROM audit_logs WHERE action='REVOKE_VIOLATION' AND target_id=?",
                violation)).isEqualTo(1);
    }

    /** FR-18：管理员新建的学生账号可以真实登录，角色固定为 STUDENT。 */
    @Test
    void newStudentAccountCanLogInWithStudentRole() throws Exception {
        postAs("/admin/users", new ResourceRequests.UserCreate("carol", "卡罗尔", "Password123!"), "admin")
            .andExpect(status().isCreated());

        var login = mvc.perform(post("/api/auth/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"carol\",\"password\":\"Password123!\"}"))
            .andExpect(status().isOk()).andReturn();
        var session = (MockHttpSession) login.getRequest().getSession(false);

        mvc.perform(get("/api/auth/me").session(session))
            .andExpect(jsonPath("$.username").value("carol"))
            .andExpect(jsonPath("$.role").value("STUDENT"));
    }

    /** FR-19：手工黑名单记录保留原因、起止时间与操作人。 */
    @Test
    void manualBlacklistRecordsWindowAndOperator() throws Exception {
        postAs("/admin/users/" + alice + "/blacklist", new CreditRequests.Blacklist(3, "恶意占座"), "admin")
            .andExpect(status().isOk());

        var record = db.one("SELECT * FROM blacklist_records WHERE user_id=? AND active=TRUE", alice);
        assertThat(record.get("reason")).isEqualTo("恶意占座");
        assertThat(record.get("created_by")).isEqualTo("admin");
        assertThat(Store.time(record, "start_at")).isEqualTo(now);
        assertThat(Store.time(record, "end_at")).isEqualTo(now.plusDays(3));

        postAs("/reservations", new BookingRequests.Booking(s1, now.plusHours(1), now.plusHours(2)), "alice")
            .andExpect(status().isForbidden());
    }

    /** FR-22：回复投诉会刷新更新时间并保留回复内容。 */
    @Test
    void complaintReplyRefreshesUpdatedAt() throws Exception {
        var created = postAs("/complaints",
            new FeedbackRequests.Complaint(null, "灯光", "自习区偏暗"), "alice")
            .andExpect(status().isCreated()).andReturn();
        long complaint = json.readTree(created.getResponse().getContentAsString()).get("id").asLong();
        var before = Store.time(db.one("SELECT created_at FROM complaints WHERE id=?", complaint), "created_at");

        clock.set(now.plusMinutes(5));
        putAs("/admin/complaints/" + complaint,
            new FeedbackRequests.Reply("RESOLVED", "已更换灯管", "PENDING"), "admin")
            .andExpect(status().isOk());

        var row = db.one("SELECT status,reply,updated_at FROM complaints WHERE id=?", complaint);
        assertThat(row.get("status")).isEqualTo("RESOLVED");
        assertThat(row.get("reply")).isEqualTo("已更换灯管");
        assertThat(Store.time(row, "updated_at")).isAfter(before);
    }

    /** FR-23/24：统计接口返回 7 日趋势，末位是今天。 */
    @Test
    void statsExposeSevenDayTrend() throws Exception {
        book("alice", s1, now.plusHours(1), now.plusHours(2));

        String body = getAs("/admin/stats", "admin").andExpect(status().isOk())
            .andExpect(jsonPath("$.trend.length()").value(7))
            .andExpect(jsonPath("$.trend[6].date").value("2026-10-29"))
            .andExpect(jsonPath("$.rooms.length()").value(1))
            .andReturn().getResponse().getContentAsString();

        assertThat(json.readTree(body).get("trend").get(6).get("bookings").asLong()).isEqualTo(1);
        assertThat(json.readTree(body).get("today_bookings").asLong()).isEqualTo(1);
    }
}
