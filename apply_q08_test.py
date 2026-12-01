# -*- coding: utf-8 -*-
"""Q-08 改口径 · 集成测试：4 条用例换成“到点自动完成”版本。"""
import io
import sys

PATH = "server/test/studyroom/WorkflowIntegrationTest.java"

OLD = '''    @Test
    void lateCheckOutWithinTheGraceWindowRecordsTheRealTime() throws Exception {
        long id = book("alice", s1, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusMinutes(60));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());

        clock.set(now.plusMinutes(125)); // 结束（11:00）5 分钟后才签退
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isOk());

        var row = db.one("SELECT status,check_out_at FROM reservations WHERE id=?", id);
        assertThat(row.get("status")).isEqualTo("COMPLETED");
        // 记真实签退时间，而不是被夹到 end_at 上假装准时
        assertThat(Store.time(row, "check_out_at")).isEqualTo(now.plusMinutes(125));
        assertThat(db.count("SELECT COUNT(*) FROM violations WHERE reservation_id=?", id)).isZero();
    }

    @Test
    void lateCheckOutBeyondTheGraceWindowIsRejected() throws Exception {
        long id = book("alice", s2, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusMinutes(60));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());

        clock.set(now.plusMinutes(140)); // 结束（11:00）20 分钟后
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isConflict());
        // 宽限已过，这一单留给巡检收尾，学生自己签不了
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status")).isEqualTo("CHECKED_IN");
    }

    @Test
    void sweepLeavesALateCheckOutOpenInsideTheGraceWindow() throws Exception {
        long id = book("alice", s3, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusMinutes(60));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());

        clock.set(now.plusMinutes(125));
        assertThat(fulfillment.sweep()).isZero();
        assertThat(db.one("SELECT status FROM reservations WHERE id=?", id).get("status")).isEqualTo("CHECKED_IN");
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isOk());
    }

    @Test
    void sweepClosesTheReservationAfterTheGraceWindow() throws Exception {
        long id = book("alice", s4, now.plusHours(1), now.plusHours(2));
        clock.set(now.plusMinutes(60));
        postAs("/reservations/" + id + "/check-in", Map.of(), "alice").andExpect(status().isOk());

        clock.set(now.plusMinutes(136)); // 结束（11:00）16 分钟后
        assertThat(fulfillment.sweep()).isEqualTo(1);

        var row = db.one("SELECT status,check_out_at FROM reservations WHERE id=?", id);
        assertThat(row.get("status")).isEqualTo("COMPLETED");
        assertThat(Store.time(row, "check_out_at")).isEqualTo(now.plusHours(2));
        assertThat(db.count("SELECT COUNT(*) FROM violations WHERE reservation_id=?", id)).isZero();
        postAs("/reservations/" + id + "/check-out", Map.of(), "alice").andExpect(status().isConflict());
    }'''

NEW = '''    @Test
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
    }'''

text = io.open(PATH, encoding="utf-8", newline="").read()
hits = text.count(OLD)
if hits != 1:
    print("[FAIL] %s matched %d times" % (PATH, hits))
    sys.exit(1)
io.open(PATH, "w", encoding="utf-8", newline="").write(text.replace(OLD, NEW, 1))
print("[OK] %s" % PATH)
