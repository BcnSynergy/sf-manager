import { Module } from '@nestjs/common';
import { PrismaModule } from './shared/infrastructure/persistence/prisma.module';
import { IdGeneratorModule } from './shared/infrastructure/id/id-generator.module';
import { ClockModule } from './shared/infrastructure/clock/clock.module';
import { FileStorageModule } from './shared/infrastructure/file-storage/file-storage.module';
import { EmailModule } from './shared/infrastructure/email/email.module';
import { DemoModule } from './modules/demo/demo.module';
import { PrivacyNoticeModule } from './modules/privacy-notice/privacy-notice.module';
import { HealthModule } from './modules/health/health.module';
import { UsersModule } from './modules/users/users.module';
import { UserErasureModule } from './modules/user-erasure/user-erasure.module';
import { AuthModule } from './modules/auth/auth.module';
import { CommunityModule } from './modules/community/community.module';
import { MaintenanceCompanyModule } from './modules/maintenance-company/maintenance-company.module';
import { InspectableElementModule } from './modules/inspectable-element/inspectable-element.module';
import { ChecklistQuestionModule } from './modules/checklist-question/checklist-question.module';
import { ReviewTemplateModule } from './modules/review-template/review-template.module';
import { ReviewSessionModule } from './modules/review-session/review-session.module';
import { OrganizationProfileModule } from './modules/organization-profile/organization-profile.module';
import { ReviewScheduleModule } from './modules/review-schedule/review-schedule.module';
import { ReviewerSignatureModule } from './modules/reviewer-signature/reviewer-signature.module';

// PR 4 (tasks.md Phase 7): first point every module built in PR 1-3 is
// actually wired into a running app. AuthModule self-registers the global
// APP_GUARD (auth.module.ts) — importing it here is what activates
// authentication for the whole app, so getAuthConfig() (JWT_SECRET/
// CORS_ORIGIN) now runs at boot. IdGeneratorModule is @Global(), imported
// once here so every module can inject ID_GENERATOR without re-importing it.
// CommunityModule (community PR 5) registers the admin-only /communities
// CRUD surface behind the same global AuthenticatedGuard/PermissionsGuard.
// MaintenanceCompanyModule (maintenance-company PR 8) registers the
// admin-only /maintenance-companies CRUD surface the same way.
// InspectableElementModule (inspectable-elements PR 6) registers the
// admin-only /communities/:communityId/inspectable-elements CRUD surface,
// importing CommunityModule for COMMUNITY_REPOSITORY (design.md Decision 4).
// ChecklistQuestionModule (checklist-management PR 4) registers the
// admin-only /checklist-questions CRUD surface — a global pool, no parent
// module import (design.md File Changes).
// ReviewTemplateModule (checklist-management PR 9) registers the
// admin-only /review-templates CRUD + activation surface, importing
// ChecklistQuestionModule for CHECKLIST_QUESTION_REPOSITORY (design.md
// Decision 6 — the dependency direction is review-template -> checklist-question
// only, never the reverse).
// ReviewSessionModule (review-session PR 4) registers the first
// review-session application/HTTP surface (open/resume/discard/list),
// importing CommunityModule and ReviewTemplateModule — the first two
// non-admin roles (MAINTENANCE_TECHNICIAN, COMMUNITY_REPRESENTATIVE)
// actually reach a live route here.
// OrganizationProfileModule (organization-profile PR 3) registers the
// admin-only /organization-profile read/update surface. Imports nothing —
// no cross-module dependency, no DI cycle risk (design.md Interfaces).
// ClockModule (review-schedule PR 2) is @Global() like IdGeneratorModule, so
// every module can inject CLOCK. ReviewScheduleModule (review-schedule PR 6)
// registers the read-only GET /review-schedule surface, importing
// CommunityModule and UsersModule for the two scope checkers.
// FileStorageModule (organization-logo) is @Global() too: FILE_STORAGE for
// the organization logo, reading FILE_STORAGE_DIR at boot.
// EmailModule (password-reset, ADR-018) is @Global() as well: EMAIL_SENDER,
// reading the SMTP settings at boot.
// ReviewerSignatureModule (reviewer-signature) registers /me/signature.
// DemoModule (demo-instance S6) registers the public GET /demo, reading
// DEMO_MODE at boot.
// UserErasureModule (TD-63) registers DELETE /users/:id/personal-data.
// PrivacyNoticeModule (TD-62) registers the public GET /privacy-notice,
// reading PRIVACY_* at boot.
@Module({
  imports: [
    PrismaModule,
    IdGeneratorModule,
    ClockModule,
    FileStorageModule,
    EmailModule,
    UsersModule,
    UserErasureModule,
    AuthModule,
    CommunityModule,
    MaintenanceCompanyModule,
    InspectableElementModule,
    ChecklistQuestionModule,
    ReviewTemplateModule,
    ReviewSessionModule,
    OrganizationProfileModule,
    ReviewScheduleModule,
    ReviewerSignatureModule,
    HealthModule,
    DemoModule,
    PrivacyNoticeModule,
  ],
})
export class AppModule {}
