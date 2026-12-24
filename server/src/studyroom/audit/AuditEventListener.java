package studyroom.audit;

import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import studyroom.platform.AuditEvent;

/**
 * Consumes audit events inside the publishing transaction, so the audit row is
 * committed or rolled back together with the business change.
 */
@Component
public class AuditEventListener {
    private final AuditService audit;

    public AuditEventListener(AuditService audit) {
        this.audit = audit;
    }

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT, fallbackExecution = true)
    public void onAudit(AuditEvent event) {
        audit.record(event);
    }
}
