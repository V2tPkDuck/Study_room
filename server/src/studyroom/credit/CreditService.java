package studyroom.credit;

import java.time.*;
import java.util.*;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import studyroom.platform.AuditEvent;
import studyroom.platform.IdentityService;
import studyroom.platform.PolicyService;
import studyroom.platform.Store;
import static studyroom.platform.BusinessException.require;
import static studyroom.platform.Store.flag;
import static studyroom.platform.Store.id;

/**
 * Credit and governance: violation records, the automatic blacklist threshold,
 * and administrator-issued blacklist records.
 *
 * <p>
 * Dependency rule: booking may call credit, never the reverse. The reservation
 * state change stays in BookingService; this class only keeps the account.
 */
@Service
public class CreditService {
    private final Store db;
    private final CreditRepository credit;
    private final IdentityService identity;
    private final PolicyService policy;
    private final Clock clock;
    private final ApplicationEventPublisher events;

    public CreditService(Store db, CreditRepository credit, IdentityService identity,
            PolicyService policy, Clock clock, ApplicationEventPublisher events) {
        this.db = db;
        this.credit = credit;
        this.identity = identity;
        this.policy = policy;
        this.clock = clock;
        this.events = events;
    }

    /** Deadline used by booking creation; {@code null} means no restriction. */
    public LocalDateTime blacklistUntil(long userId) {
        return credit.blacklistUntil(userId);
    }

    /** FR-08: own violations; FR-17: every record for the administrator. */
    public List<Map<String, Object>> violations(boolean admin) {
        var user = admin ? identity.admin() : identity.current();
        return credit.violations(admin, id(user, "id"));
    }

    /** FR-17: guard for manual registration; the UNIQUE key is the backstop. */
    public boolean hasViolation(long reservationId) {
        return credit.countViolationsOfReservation(reservationId) > 0;
    }

    /**
     * Records one violation and applies the automatic blacklist threshold.
     *
     * <p>
     * Must run inside the caller's transaction (default REQUIRED): if the
     * reservation update fails, the violation must roll back with it. Never
     * {@code REQUIRES_NEW}.
     */
    @Transactional
    public void record(long userId, long reservationId, String source, String reason, String actor) {
        var now = LocalDateTime.now(clock);
        long violation = credit.insertViolation(userId, reservationId, source, reason, actor, now);
        events.publishEvent(new AuditEvent(actor, "VIOLATION", "VIOLATION", violation, reason));

        var p = policy.current();
        long count = credit.countActiveViolations(userId);
        if (count >= id(p, "blacklist_threshold")) {
            applyBlacklist(userId, "有效违约达到 " + count + " 次", (int) id(p, "blacklist_days"), "SYSTEM");
        }
    }

    /**
     * FR-17: revoke one violation and re-apply the automatic threshold.
     *
     * <p>
     * Revoking means the record no longer counts, so the blacklist it triggered is
     * a derived value and has to be recalculated: once the valid count drops below
     * the threshold the SYSTEM record is released. Administrator-issued records are
     * left untouched — this method did not make that decision.
     */
    @Transactional
    public void revoke(long violationId, String reason) {
        db.lock();
        var admin = identity.admin();
        var v = credit.violation(violationId);
        require(!flag(v, "revoked"), 409, "记录已撤销");
        credit.revokeViolation(violationId, reason);
        events.publishEvent(new AuditEvent((String) admin.get("username"), "REVOKE_VIOLATION", "VIOLATION",
                violationId, reason));
        recalculateAutomaticBlacklist(id(v, "user_id"), (String) admin.get("username"));
    }

    /**
     * Keeps the automatic blacklist in step with the valid violation count: below
     * the threshold a SYSTEM record is released and the deadline on the account
     * falls back to whatever records remain active.
     */
    private void recalculateAutomaticBlacklist(long userId, String actor) {
        var now = LocalDateTime.now(clock);
        long count = credit.countActiveViolations(userId);
        if (count >= id(policy.current(), "blacklist_threshold"))
            return;
        if (!credit.hasActiveAutomaticBlacklist(userId, now))
            return;

        credit.releaseActiveAutomaticBlacklist(userId, now, actor,
            "有效违约降为 " + count + " 次，未达阈值，自动解除");
        identity.setBlacklistUntil(userId, credit.latestActiveBlacklistEnd(userId, now));
        events.publishEvent(new AuditEvent(actor, "RELEASE_BLACKLIST", "BLACKLIST", userId,
            "撤销违约后自动解除（有效违约 " + count + " 次）"));
    }

    /**
     * FR-19: administrator adds a blacklist record with its own reason and date
     * range.
     */
    @Transactional
    public long manualBlacklist(long userId, CreditRequests.Blacklist input) {
        db.lock();
        var admin = identity.admin();
        credit.requireUser(userId);
        var now = LocalDateTime.now(clock);
        var end = now.plusDays(input.days());
        long record = credit.insertBlacklist(userId, input.reason(), now, end, (String) admin.get("username"));
        extendBlacklistUntil(userId, end);
        events.publishEvent(new AuditEvent((String) admin.get("username"), "BLACKLIST", "BLACKLIST", record,
                input.reason()));
        return record;
    }

    /**
     * FR-19: releases every active record and recomputes the deadline on the
     * account.
     */
    @Transactional
    public void release(long userId, String reason) {
        db.lock();
        var admin = identity.admin();
        credit.requireUser(userId);
        require(credit.countActiveBlacklist(userId) > 0, 409, "该学生当前没有有效黑名单");
        var now = LocalDateTime.now(clock);
        credit.releaseActiveBlacklist(userId, now, (String) admin.get("username"), reason);
        identity.setBlacklistUntil(userId, credit.latestActiveBlacklistEnd(userId, now));
        events.publishEvent(new AuditEvent((String) admin.get("username"), "RELEASE_BLACKLIST", "BLACKLIST",
                userId, reason));
    }

    /** FR-19: blacklist history of one student. */
    public List<Map<String, Object>> records(long userId) {
        identity.admin();
        return credit.blacklistRecords(userId);
    }

    /**
     * Automatic blacklist: reuse an active record, so a repeated sweep or retry
     * never extends the end date.
     */
    private void applyBlacklist(long userId, String reason, int days, String actor) {
        var now = LocalDateTime.now(clock);
        if (credit.hasActiveBlacklist(userId, now))
            return;

        var end = now.plusDays(days);
        long record = credit.insertBlacklist(userId, reason, now, end, actor);
        extendBlacklistUntil(userId, end);
        events.publishEvent(new AuditEvent(actor, "BLACKLIST", "BLACKLIST", record, reason));
    }

    /** {@code app_users.blacklist_until} is written only by IdentityService. */
    private void extendBlacklistUntil(long userId, LocalDateTime end) {
        var current = credit.blacklistUntil(userId);
        if (current == null || current.isBefore(end)) {
            identity.setBlacklistUntil(userId, end);
        }
    }
}
