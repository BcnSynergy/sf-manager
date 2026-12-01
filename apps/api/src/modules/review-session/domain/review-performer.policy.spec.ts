import type { ReviewFrequency } from '../../checklist-question/domain/review-frequency';
import type { Role } from '../../users/domain/role';
import { canPerformReview } from './review-performer.policy';

// spec.md "Annual Reviews Are Reserved for Maintenance Technicians".
describe('canPerformReview', () => {
  it('lets a maintenance technician perform an ANNUAL review', () => {
    expect(canPerformReview('MAINTENANCE_TECHNICIAN', 'ANNUAL')).toBe(true);
  });

  it.each<Role>([
    'COMMUNITY_REPRESENTATIVE',
    'SYSTEM_ADMIN',
    'MANAGER',
    'MAINTENANCE_COMPANY_MANAGER',
  ])('refuses an ANNUAL review to %s', (role) => {
    expect(canPerformReview(role, 'ANNUAL')).toBe(false);
  });

  it.each<ReviewFrequency>(['MONTHLY', 'QUARTERLY', 'SEMIANNUAL'])(
    'does not restrict a %s review for a representative',
    (frequency) => {
      expect(canPerformReview('COMMUNITY_REPRESENTATIVE', frequency)).toBe(
        true,
      );
    },
  );
});
