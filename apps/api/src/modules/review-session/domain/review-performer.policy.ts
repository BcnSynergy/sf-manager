import type { ReviewFrequency } from '../../checklist-question/domain/review-frequency';
import type { Role } from '../../users/domain/role';

// review-session-management "Annual Reviews Are Reserved for Maintenance
// Technicians" (TD-57): RIPCI's Tabla II reserves the annual tier for the
// manufacturer's or a maintenance company's staff, never the owner or
// occupant (docs/compliance/ripci-extinguisher-maintenance-program.md).
// The single rule behind the offered templates, opening and completing.
// It allows one role instead of refusing one, so a new role fails closed.
export function canPerformReview(
  role: Role,
  frequency: ReviewFrequency,
): boolean {
  return frequency !== 'ANNUAL' || role === 'MAINTENANCE_TECHNICIAN';
}
