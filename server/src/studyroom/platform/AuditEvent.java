package studyroom.platform;

/**
 * Contract for audit events.
 *
 * <p>Business modules publish this message after a state change; the audit
 * module consumes it and is the only writer of {@code audit_logs}.
 */
public record AuditEvent(String actor, String action, String targetType, Long targetId, String detail) {
}
