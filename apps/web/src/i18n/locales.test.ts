import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import es from './locales/es.json';
import ca from './locales/ca.json';

// Structural i18n parity guard (spec "Internationalization Coverage",
// design.md Testing Strategy: "Key-set equality test over the 3 locale
// JSONs"). This does NOT check translation quality/content — only that the
// three locale files expose the identical set of nested key paths, so a key
// added to `en.json` in one PR can never silently ship without its `es`/`ca`
// counterpart.

type LocaleTree = { [key: string]: string | LocaleTree };

function collectKeyPaths(tree: LocaleTree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      return [path];
    }
    return collectKeyPaths(value, path);
  });
}

describe('locale key-set parity (en/es/ca)', () => {
  const locales: Record<string, LocaleTree> = {
    en: en as LocaleTree,
    es: es as LocaleTree,
    ca: ca as LocaleTree,
  };

  const keyPathsByLocale = Object.fromEntries(
    Object.entries(locales).map(([name, tree]) => [name, new Set(collectKeyPaths(tree))]),
  );

  it('en and es expose the same nested key paths', () => {
    const missingFromEs = [...keyPathsByLocale.en].filter((k) => !keyPathsByLocale.es.has(k));
    const extraInEs = [...keyPathsByLocale.es].filter((k) => !keyPathsByLocale.en.has(k));

    expect(missingFromEs).toEqual([]);
    expect(extraInEs).toEqual([]);
  });

  it('en and ca expose the same nested key paths', () => {
    const missingFromCa = [...keyPathsByLocale.en].filter((k) => !keyPathsByLocale.ca.has(k));
    const extraInCa = [...keyPathsByLocale.ca].filter((k) => !keyPathsByLocale.en.has(k));

    expect(missingFromCa).toEqual([]);
    expect(extraInCa).toEqual([]);
  });

  it('no locale is missing any key path present in another locale', () => {
    const allKeyPaths = new Set([
      ...keyPathsByLocale.en,
      ...keyPathsByLocale.es,
      ...keyPathsByLocale.ca,
    ]);

    for (const [localeName, keyPaths] of Object.entries(keyPathsByLocale)) {
      const missing = [...allKeyPaths].filter((k) => !keyPaths.has(k));
      expect(missing, `${localeName} is missing key paths: ${missing.join(', ')}`).toEqual([]);
    }
  });

  // Existence guard (community-minimal-ui PR8, task 8.1). The parity checks
  // above only prove the 3 locale files agree with EACH OTHER — they cannot
  // catch a key that is referenced by application code but absent from ALL
  // THREE locales at once (exactly what happened to `community.error.*`
  // across PR2/PR3: error-messages.ts referenced the keys, but none of the
  // 3 locale JSONs ever defined them, so cross-locale parity held trivially
  // while every one of those keys rendered as a raw i18next fallback key
  // instead of translated text). This is a fixed, hand-maintained list of
  // every `community.*` key path referenced by source across PR1-PR8 —
  // independent of what the locale files currently contain — so a future
  // PR that adds a new call site without adding its translation fails here.
  const REQUIRED_COMMUNITY_KEY_PATHS = [
    // list (Phase 4/5/6/7)
    'community.list.title',
    'community.list.loading',
    'community.list.empty',
    'community.list.columnName',
    'community.list.columnAddress',
    'community.list.columnLocale',
    'community.list.delete',
    'community.list.deleteConfirmTitle',
    'community.list.deleteConfirmMessage',
    'community.list.createLink',
    'community.list.editLink',
    'community.list.viewLink',
    // locale label map (Phase 4)
    'community.locale.en',
    'community.locale.es',
    'community.locale.ca',
    // assignment status label map (Phase 3)
    'community.assignment.columnUser',
    'community.assignment.columnStatus',
    'community.assignment.columnActions',
    'community.assignment.selectPlaceholder',
    'community.assignment.accountDeactivated',
    'community.assignment.deletedUser',
    'community.assignment.status.active',
    'community.assignment.status.deactivated',
    // create (Phase 5)
    'community.create.title',
    'community.create.nameLabel',
    'community.create.addressLabel',
    'community.create.localeLabel',
    'community.create.submitLabel',
    'community.create.validationError',
    // edit (Phase 6)
    'community.edit.title',
    'community.edit.nameLabel',
    'community.edit.addressLabel',
    'community.edit.localeLabel',
    'community.edit.submitLabel',
    'community.edit.validationError',
    'community.edit.notFound',
    // detail (Phase 7)
    'community.detail.title',
    'community.detail.nameLabel',
    'community.detail.addressLabel',
    'community.detail.localeLabel',
    'community.detail.notFound',
    // detail nav-link to inspectable elements (Phase 9)
    'community.detail.elementsLink',
    // representatives / technicians AssignmentSection keys (Phase 7)
    'community.representatives.title',
    'community.representatives.empty',
    'community.representatives.assignLabel',
    'community.representatives.confirmTitle',
    'community.representatives.confirmMessage',
    'community.representatives.ineligible',
    'community.representatives.lostRole',
    'community.technicians.title',
    'community.technicians.empty',
    'community.technicians.assignLabel',
    'community.technicians.confirmTitle',
    'community.technicians.confirmMessage',
    'community.technicians.ineligible',
    'community.technicians.lostRole',
    // error-messages.ts mapping targets (Phase 2, closed in PR8)
    'community.error.assignmentExists',
    'community.error.ineligibleRole',
    'community.error.tryAgain',
    'community.error.validationFailed',
    'community.error.assignmentTargetNotFound',
    'community.error.notFound',
  ];

  // Existence guard for maintenance-company (Phase 9), same rationale as
  // REQUIRED_COMMUNITY_KEY_PATHS above — a fixed, hand-maintained list of
  // every `maintenanceCompany.*` key path referenced by source in PR9, so a
  // future PR that adds a new call site without adding its translation
  // fails here rather than silently rendering the raw key.
  const REQUIRED_MAINTENANCE_COMPANY_KEY_PATHS = [
    // list (Phase 9)
    'maintenanceCompany.list.title',
    'maintenanceCompany.list.loading',
    'maintenanceCompany.list.empty',
    'maintenanceCompany.list.columnName',
    'maintenanceCompany.list.columnTaxId',
    'maintenanceCompany.list.columnContactInfo',
    'maintenanceCompany.list.createLink',
    'maintenanceCompany.list.editLink',
    // create (Phase 9)
    'maintenanceCompany.create.title',
    'maintenanceCompany.create.nameLabel',
    'maintenanceCompany.create.taxIdLabel',
    'maintenanceCompany.create.contactInfoLabel',
    'maintenanceCompany.create.submitLabel',
    'maintenanceCompany.create.validationError',
    // edit (Phase 10)
    'maintenanceCompany.edit.title',
    'maintenanceCompany.edit.nameLabel',
    'maintenanceCompany.edit.taxIdLabel',
    'maintenanceCompany.edit.contactInfoLabel',
    'maintenanceCompany.edit.submitLabel',
    'maintenanceCompany.edit.validationError',
    'maintenanceCompany.edit.notFound',
    'maintenanceCompany.edit.deleteLabel',
    'maintenanceCompany.edit.deleteConfirmTitle',
    'maintenanceCompany.edit.deleteConfirmMessage',
    // error-messages.ts mapping targets (Phase 9)
    'maintenanceCompany.error.duplicateTaxId',
    'maintenanceCompany.error.hasActiveUsers',
    'maintenanceCompany.error.validationFailed',
    'maintenanceCompany.error.notFound',
    // id -> name resolution fallback (design.md Decision 7, used from
    // Phase 11 onward, defined now so the key exists before it is consumed)
    'maintenanceCompany.unknown',
  ];

  // Existence guard for the users-side maintenance-company additions
  // (Phase 11), same rationale as REQUIRED_COMMUNITY_KEY_PATHS /
  // REQUIRED_MAINTENANCE_COMPANY_KEY_PATHS above.
  const REQUIRED_USER_MAINTENANCE_COMPANY_KEY_PATHS = [
    // list column (Phase 11)
    'users.list.columnCompany',
    // create/edit company selector (Phase 11)
    'users.create.companyLabel',
    'users.create.companyPlaceholder',
    'users.edit.companyLabel',
    'users.edit.companyPlaceholder',
    // error-messages.ts mapping targets (Phase 11)
    'users.error.maintenanceCompanyRequired',
    'users.error.maintenanceCompanyNotAllowed',
    'users.error.maintenanceCompanyNotFound',
  ];

  // Existence guard for inspectable-element (Phase 7), same rationale as
  // REQUIRED_COMMUNITY_KEY_PATHS above — a fixed, hand-maintained list of
  // every `inspectableElement.*` key path referenced by source in PR7, so a
  // future PR that adds a new call site without adding its translation
  // fails here rather than silently rendering the raw key.
  const REQUIRED_INSPECTABLE_ELEMENT_KEY_PATHS = [
    // list (Phase 7)
    'inspectableElement.list.title',
    'inspectableElement.list.loading',
    'inspectableElement.list.empty',
    'inspectableElement.list.columnType',
    'inspectableElement.list.columnName',
    'inspectableElement.list.columnDescription',
    'inspectableElement.list.columnLocation',
    'inspectableElement.list.columnSerialNumber',
    'inspectableElement.list.columnInstalledAt',
    'inspectableElement.list.createLink',
    // code column + per-row print link (Phase 6)
    'inspectableElement.list.columnCode',
    'inspectableElement.list.columnActions',
    'inspectableElement.list.editLink',
    'inspectableElement.list.printLink',
    // create (Phase 7)
    'inspectableElement.create.title',
    'inspectableElement.create.typeLabel',
    'inspectableElement.create.nameLabel',
    'inspectableElement.create.descriptionLabel',
    'inspectableElement.create.locationLabel',
    'inspectableElement.create.serialNumberLabel',
    'inspectableElement.create.installedAtLabel',
    'inspectableElement.create.submitLabel',
    'inspectableElement.create.validationError',
    // error-messages.ts mapping targets (Phase 7)
    'inspectableElement.error.validationFailed',
    'inspectableElement.error.notFound',
    // element-type-labels.ts mapping targets (Phase 7)
    'inspectableElement.type.extinguisher',
    // edit (Phase 8)
    'inspectableElement.edit.title',
    'inspectableElement.edit.typeLabel',
    'inspectableElement.edit.nameLabel',
    'inspectableElement.edit.descriptionLabel',
    'inspectableElement.edit.locationLabel',
    'inspectableElement.edit.serialNumberLabel',
    'inspectableElement.edit.installedAtLabel',
    'inspectableElement.edit.submitLabel',
    'inspectableElement.edit.validationError',
    'inspectableElement.edit.notFound',
    'inspectableElement.edit.deleteLabel',
    'inspectableElement.edit.deleteConfirmTitle',
    'inspectableElement.edit.deleteConfirmMessage',
    // label page (Phase 6)
    'inspectableElement.label.title',
    'inspectableElement.label.loading',
    'inspectableElement.label.notFound',
    'inspectableElement.label.nameLabel',
    'inspectableElement.label.locationLabel',
    'inspectableElement.label.communityLabel',
    'inspectableElement.label.printLabel',
  ];

  // Existence guard for checklist-question (Phase 5), same rationale as
  // REQUIRED_COMMUNITY_KEY_PATHS above — a fixed, hand-maintained list of
  // every `checklistQuestion.*` key path referenced by source in PR5, so a
  // future PR that adds a new call site without adding its translation
  // fails here rather than silently rendering the raw key.
  const REQUIRED_CHECKLIST_QUESTION_KEY_PATHS = [
    // list (Phase 5)
    'checklistQuestion.list.title',
    'checklistQuestion.list.loading',
    'checklistQuestion.list.empty',
    'checklistQuestion.list.columnText',
    'checklistQuestion.list.columnFrequencies',
    'checklistQuestion.list.columnActions',
    'checklistQuestion.list.createLink',
    'checklistQuestion.list.editLink',
    'checklistQuestion.list.delete',
    'checklistQuestion.list.deleteConfirmTitle',
    'checklistQuestion.list.deleteConfirmMessage',
    // create (Phase 5)
    'checklistQuestion.create.title',
    'checklistQuestion.create.typeLabel',
    'checklistQuestion.create.frequenciesLabel',
    'checklistQuestion.create.textLabel',
    'checklistQuestion.create.submitLabel',
    'checklistQuestion.create.validationError',
    // edit (Phase 5)
    'checklistQuestion.edit.title',
    'checklistQuestion.edit.typeLabel',
    'checklistQuestion.edit.frequenciesLabel',
    'checklistQuestion.edit.textLabel',
    'checklistQuestion.edit.submitLabel',
    'checklistQuestion.edit.validationError',
    'checklistQuestion.edit.notFound',
    'checklistQuestion.edit.deleteLabel',
    'checklistQuestion.edit.deleteConfirmTitle',
    'checklistQuestion.edit.deleteConfirmMessage',
    // error-messages.ts mapping targets (Phase 5)
    'checklistQuestion.error.validationFailed',
    'checklistQuestion.error.notFound',
    // review-frequency-labels.ts mapping targets (Phase 5)
    'checklistQuestion.frequency.monthly',
    'checklistQuestion.frequency.quarterly',
    'checklistQuestion.frequency.semiannual',
    'checklistQuestion.frequency.annual',
  ];

  // Existence guard for review-template (Phase 10), same rationale as
  // REQUIRED_CHECKLIST_QUESTION_KEY_PATHS above — a fixed, hand-maintained
  // list of every `reviewTemplate.*` key path referenced by source in
  // PR10, so a future PR that adds a new call site without adding its
  // translation fails here rather than silently rendering the raw key.
  const REQUIRED_REVIEW_TEMPLATE_KEY_PATHS = [
    // list (Phase 10)
    'reviewTemplate.list.title',
    'reviewTemplate.list.loading',
    'reviewTemplate.list.empty',
    'reviewTemplate.list.columnName',
    'reviewTemplate.list.columnVersion',
    'reviewTemplate.list.columnStatus',
    'reviewTemplate.list.columnActions',
    'reviewTemplate.list.createLink',
    'reviewTemplate.list.viewLink',
    'reviewTemplate.list.noVersion',
    // create (Phase 10)
    'reviewTemplate.create.title',
    'reviewTemplate.create.typeLabel',
    'reviewTemplate.create.frequencyLabel',
    'reviewTemplate.create.nameLabel',
    'reviewTemplate.create.submitLabel',
    'reviewTemplate.create.validationError',
    // detail / builder (Phase 10)
    'reviewTemplate.detail.title',
    'reviewTemplate.detail.notFound',
    'reviewTemplate.detail.nameLabel',
    'reviewTemplate.detail.typeLabel',
    'reviewTemplate.detail.frequencyLabel',
    'reviewTemplate.detail.versionLabel',
    'reviewTemplate.detail.statusLabel',
    'reviewTemplate.detail.questionsTitle',
    'reviewTemplate.detail.questionsEmpty',
    'reviewTemplate.detail.moveUp',
    'reviewTemplate.detail.moveDown',
    'reviewTemplate.detail.removeQuestion',
    'reviewTemplate.detail.pickerTitle',
    'reviewTemplate.detail.showAllFrequencies',
    'reviewTemplate.detail.poolEmpty',
    'reviewTemplate.detail.addQuestion',
    'reviewTemplate.detail.saveLabel',
    'reviewTemplate.detail.activateLabel',
    'reviewTemplate.detail.activateConfirmTitle',
    'reviewTemplate.detail.activateConfirmMessageWithRetirement',
    'reviewTemplate.detail.activateConfirmMessageFirst',
    'reviewTemplate.detail.deleteLabel',
    'reviewTemplate.detail.deleteConfirmTitle',
    'reviewTemplate.detail.deleteConfirmMessage',
    // error-messages.ts mapping targets (Phase 10)
    'reviewTemplate.error.notFound',
    'reviewTemplate.error.notEditable',
    'reviewTemplate.error.empty',
    'reviewTemplate.error.draftExists',
    'reviewTemplate.error.activationConflict',
    'reviewTemplate.error.questionNotFound',
    'reviewTemplate.error.validationFailed',
    // template-status-labels.ts mapping targets (Phase 10)
    'reviewTemplate.status.draft',
    'reviewTemplate.status.active',
    'reviewTemplate.status.retired',
  ];

  // Existence guard for review-session (Phase 7), same rationale as
  // REQUIRED_COMMUNITY_KEY_PATHS above — a fixed, hand-maintained list of
  // every `reviewSession.*` key path referenced by source in PR7, so a
  // future PR that adds a new call site without adding its translation
  // fails here rather than silently rendering the raw key.
  const REQUIRED_REVIEW_SESSION_KEY_PATHS = [
    // entry point (ReviewSessionsPage)
    'reviewSession.entry.title',
    'reviewSession.entry.loading',
    'reviewSession.entry.error',
    'reviewSession.entry.empty',
    'reviewSession.entry.startLink',
    'reviewSession.entry.columnStarted',
    // names shared by the entry point and the walk (EN-270, EN-72)
    'reviewSession.names.community',
    'reviewSession.names.communityUnknown',
    'reviewSession.names.template',
    'reviewSession.names.templateUnknown',
    'reviewSession.names.frequency',
    'reviewSession.names.frequencyUnknown',
    'reviewSession.names.element',
    'reviewSession.names.elementUnknown',
    'reviewSession.entry.resumeLink',
    // review-history entry-point link (review-history change, Phase 5)
    'reviewSession.entry.historyLink',
    // open form (ReviewSessionNewPage)
    'reviewSession.new.title',
    'reviewSession.new.loading',
    'reviewSession.new.error',
    'reviewSession.new.communitiesEmpty',
    'reviewSession.new.templatesEmpty',
    'reviewSession.new.communityLabel',
    'reviewSession.new.templateLabel',
    'reviewSession.new.submitLabel',
    'reviewSession.new.validationError',
    // the walk (ReviewSessionDetailPage)
    'reviewSession.detail.title',
    'reviewSession.detail.loading',
    'reviewSession.detail.notFound',
    'reviewSession.detail.error',
    'reviewSession.detail.statusLabel',
    'reviewSession.detail.statusDraft',
    'reviewSession.detail.statusCompleted',
    'reviewSession.detail.coverageLabel',
    'reviewSession.detail.fieldCoverage',
    'reviewSession.detail.completedNotice',
    'reviewSession.detail.documentLink',
    'reviewSession.detail.codeLabel',
    'reviewSession.detail.codeSubmitLabel',
    'reviewSession.detail.codeValidationError',
    'reviewSession.detail.entriesTitle',
    'reviewSession.detail.entriesEmpty',
    'reviewSession.detail.columnResult',
    'reviewSession.detail.columnObservations',
    'reviewSession.detail.entryReviewed',
    'reviewSession.detail.entryUnreviewed',
    'reviewSession.detail.completeLabel',
    'reviewSession.detail.completeConfirmTitle',
    'reviewSession.detail.completeConfirmMessage',
    'reviewSession.detail.completeError',
    'reviewSession.detail.unreviewedGapsTitle',
    'reviewSession.detail.unreviewedGapsElementLink',
    'reviewSession.detail.discardLabel',
    'reviewSession.detail.discardConfirmTitle',
    'reviewSession.detail.discardConfirmMessage',
    'reviewSession.detail.discardError',
    // answer form and read-only view (ReviewSessionElementPage)
    'reviewSession.element.title',
    'reviewSession.element.readOnlyTitle',
    'reviewSession.element.loading',
    'reviewSession.element.notFound',
    'reviewSession.element.error',
    'reviewSession.element.questionsTitle',
    'reviewSession.element.markUnreviewedToggle',
    'reviewSession.element.observationsLabel',
    'reviewSession.element.saveLabel',
    'reviewSession.element.saveError',
    'reviewSession.element.saveConfirmation',
    'reviewSession.element.backLabel',
    'reviewSession.element.unreviewedLabel',
    'reviewSession.element.notRecorded',
    // answer-value-labels.ts mapping targets
    'reviewSession.answer.yes',
    'reviewSession.answer.no',
    'reviewSession.answer.notApplicable',
    // error-messages.ts mapping targets
    'reviewSession.error.communityNotInScope',
    'reviewSession.error.activeTemplateNotFound',
    'reviewSession.error.annualReviewNotAllowed',
    'reviewSession.error.openDraftAlreadyExists',
    'reviewSession.error.sessionNotFound',
    'reviewSession.error.sessionNotEditable',
    'reviewSession.error.elementNotFound',
    'reviewSession.error.answersDoNotMatchTemplate',
    'reviewSession.error.missingObservations',
    'reviewSession.error.missingAnswers',
    'reviewSession.error.signatureRequired',
    'reviewSession.error.unreviewedElementsWithoutReason',
    'reviewSession.error.validationFailed',
  ];

  // Existence guard for review-history (review-history change, Phase 5),
  // same rationale as REQUIRED_COMMUNITY_KEY_PATHS above — a fixed,
  // hand-maintained list of every `reviewHistory.*` key path referenced by
  // source in this change's web PR, so a future PR that adds a new call
  // site without adding its translation fails here rather than silently
  // rendering the raw key.
  const REQUIRED_REVIEW_HISTORY_KEY_PATHS = [
    // list (ReviewHistoryPage)
    'reviewHistory.list.title',
    'reviewHistory.list.loading',
    'reviewHistory.list.error',
    'reviewHistory.list.empty',
    'reviewHistory.list.columnCommunity',
    'reviewHistory.list.columnCompletedAt',
    'reviewHistory.list.communityUnknown',
    'reviewHistory.list.openLink',
    // performer column (review-history-company-scope, Phase 5)
    'reviewHistory.list.columnPerformer',
    'reviewHistory.list.performerUnknown',
    // detail (ReviewHistoryDetailPage)
    'reviewHistory.detail.title',
    'reviewHistory.detail.loading',
    'reviewHistory.detail.fieldCompletedAt',
    'reviewHistory.detail.fieldPerformer',
    'reviewHistory.detail.fieldCoverage',
    'reviewHistory.detail.coverageLabel',
    'reviewHistory.detail.entriesTitle',
    'reviewHistory.detail.entriesEmpty',
    'reviewHistory.detail.elementCodeUnknown',
    'reviewHistory.detail.questionTextUnknown',
    'reviewHistory.detail.entryUnreviewedLabel',
    // performer line (review-history-company-scope, Phase 5)
    'reviewHistory.detail.performerUnknown',
  ];

  // Existence guard for the global nav (nav-menu change, Phase 1/3), same
  // rationale as REQUIRED_COMMUNITY_KEY_PATHS above — a fixed,
  // hand-maintained list of every `nav.*` key path referenced by
  // apps/web/src/layout/AppLayout.tsx, so a future PR that adds a new nav
  // item without adding its translation fails here rather than silently
  // rendering the raw key.
  const REQUIRED_NAV_KEY_PATHS = [
    'nav.label',
    'nav.home',
    'nav.users',
    'nav.communities',
    'nav.maintenanceCompanies',
    'nav.checklistQuestions',
    'nav.reviewTemplates',
    'nav.reviewSessions',
    'nav.reviewHistory',
    // organization-profile nav item (Phase 6, tasks.md 6.1/6.2)
    'nav.organizationProfile',
  ];

  // Existence guard for organization-profile (Phase 6), same rationale as
  // REQUIRED_COMMUNITY_KEY_PATHS above — a fixed, hand-maintained list of
  // every `organizationProfile.*` key path referenced by
  // OrganizationProfilePage.tsx, so a future PR that adds a new call site
  // without adding its translation fails here rather than silently
  // rendering the raw key.
  const REQUIRED_ORGANIZATION_PROFILE_KEY_PATHS = [
    'organizationProfile.title',
    'organizationProfile.loading',
    'organizationProfile.errorState',
    'organizationProfile.incomplete',
    'organizationProfile.nameLabel',
    'organizationProfile.legalNameLabel',
    'organizationProfile.taxIdLabel',
    'organizationProfile.addressLabel',
    'organizationProfile.phoneLabel',
    'organizationProfile.emailLabel',
    'organizationProfile.submitLabel',
    'organizationProfile.clearedFieldError',
    'organizationProfile.emptySubmitError',
    'organizationProfile.validationError',
    'organizationProfile.saveError',
    'organizationProfile.saveSuccess',
  ];

  // Existence guard for review-export's web page shell (PR 10), same
  // rationale as REQUIRED_COMMUNITY_KEY_PATHS above — a fixed,
  // hand-maintained list of every `reviewDocument.*` key path referenced by
  // ReviewDocumentPage.tsx, so a future PR that adds a new call site
  // without adding its translation fails here rather than silently
  // rendering the raw key. Grows in PR 11-13 with the letterhead,
  // session-data, record, print and "View document" link keys.
  const REQUIRED_REVIEW_DOCUMENT_KEY_PATHS = [
    'reviewDocument.title',
    'reviewDocument.loading',
    'reviewDocument.unreachable',
    // Header regions (PR 11): letterhead, session data, signature footer.
    'reviewDocument.letterhead.incompleteWarning',
    'reviewDocument.session.title',
    'reviewDocument.session.communityLabel',
    'reviewDocument.session.communityUnknown',
    'reviewDocument.session.elementTypeLabel',
    'reviewDocument.session.frequencyLabel',
    'reviewDocument.session.templateNameLabel',
    'reviewDocument.session.templateVersionLabel',
    'reviewDocument.session.startedAtLabel',
    'reviewDocument.session.completedAtLabel',
    'reviewDocument.session.companyLabel',
    'reviewDocument.session.companyUnknown',
    'reviewDocument.footer.signedByLabel',
    'reviewDocument.footer.signerUnknown',
    'reviewDocument.footer.signedAtLabel',
    // reviewer-signature T3: the signature image's alt text.
    'reviewDocument.footer.signatureAlt',
    // Record and print (PR 12): record region, neutral element label, print control.
    'reviewDocument.record.title',
    'reviewDocument.record.elementUnknown',
    'reviewDocument.record.questionTextUnknown',
    'reviewDocument.record.unreviewedLabel',
    // EN-227: photos in the record.
    'reviewDocument.record.photoAlt',
    'reviewDocument.record.photosLoadError',
    // EN-231: printed note while the photo list is pending.
    'reviewDocument.record.photosLoading',
    // EN-228: photos whose element has no entry.
    'reviewDocument.record.otherPhotosTitle',
    'reviewDocument.record.otherPhotoAlt',
    'reviewDocument.print.button',
    // View document link (review-export PR 13, task 13.4). Sits under
    // reviewDocument.* (not reviewHistory.*) per review-document-ui spec's
    // "Internationalization Coverage": "every key this change introduces
    // MUST be listed in REQUIRED_REVIEW_DOCUMENT_KEY_PATHS" (verify-report
    // W-5).
    'reviewHistory.detail.documentLink',
  ];

  // Existence guard for review-history-manager-capability (PR 4), same
  // rationale as REQUIRED_COMMUNITY_KEY_PATHS above — a fixed,
  // hand-maintained list of every `users.edit.capabilities*` /
  // `users.error.managerCapabilitiesNotAllowed` key path referenced by
  // source in this PR, so a future PR that adds a new call site without
  // adding its translation fails here rather than silently rendering the
  // raw key.
  const REQUIRED_MANAGER_CAPABILITY_KEY_PATHS = [
    // UserEditPage role-conditional toggle (design.md Decision 7)
    'users.edit.capabilitiesLabel',
    'users.edit.viewAllReviewsLabel',
    // error-messages.ts mapping target (design.md Decision 6)
    'users.error.managerCapabilitiesNotAllowed',
  ];

  // Existence guard for review-history-per-element (PR 3), same rationale as
  // REQUIRED_COMMUNITY_KEY_PATHS above — a fixed, hand-maintained list of
  // every `reviewHistory.elementHistory.*` / `reviewHistory.detail.
  // elementHistoryLink` / `inspectableElement.list.historyLink` key path
  // referenced by source in this PR, so a future PR that adds a new call
  // site without adding its translation fails here rather than silently
  // rendering the raw key.
  const REQUIRED_ELEMENT_HISTORY_KEY_PATHS = [
    // per-row link on CommunityElementsListPage (task 3.4)
    'inspectableElement.list.historyLink',
    // per-entry link on ReviewHistoryDetailPage (task 3.5)
    'reviewHistory.detail.elementHistoryLink',
    // ElementReviewHistoryPage (task 3.2)
    'reviewHistory.elementHistory.title',
    'reviewHistory.elementHistory.loading',
    'reviewHistory.elementHistory.fieldCode',
    'reviewHistory.elementHistory.fieldType',
    'reviewHistory.elementHistory.fieldLocation',
    'reviewHistory.elementHistory.fieldCommunity',
    'reviewHistory.elementHistory.fieldState',
    'reviewHistory.elementHistory.communityUnknown',
    'reviewHistory.elementHistory.entriesTitle',
    'reviewHistory.elementHistory.entriesEmpty',
    'reviewHistory.elementHistory.columnRecordedAt',
    'reviewHistory.elementHistory.columnPerformer',
    'reviewHistory.elementHistory.columnResult',
    'reviewHistory.elementHistory.columnObservations',
    'reviewHistory.elementHistory.performerUnknown',
    'reviewHistory.elementHistory.reviewedLabel',
    'reviewHistory.elementHistory.unreviewedLabel',
    'reviewHistory.elementHistory.openLink',
  ];

  // Existence guard for review-schedule (PR 7): every `reviewSchedule.*` key
  // path referenced by the schedule label helpers and, from PR 8, the page.
  // Same rationale as REQUIRED_COMMUNITY_KEY_PATHS above.
  const REQUIRED_REVIEW_SCHEDULE_KEY_PATHS = [
    'reviewSchedule.title',
    'reviewSchedule.loading',
    'reviewSchedule.error',
    'reviewSchedule.empty',
    'reviewSchedule.columnCommunity',
    'reviewSchedule.columnElementType',
    'reviewSchedule.columnStatus',
    'reviewSchedule.columnReason',
    'reviewSchedule.columnLastReview',
    'reviewSchedule.neverReviewed',
    'reviewSchedule.status.overdue',
    'reviewSchedule.status.neverReviewed',
    'reviewSchedule.status.upcoming',
    'reviewSchedule.status.upToDate',
    'reviewSchedule.reason.quarterMissed',
    'reviewSchedule.reason.quarterDue',
    'reviewSchedule.reason.annualOverdue',
    'reviewSchedule.reason.annualDue',
    'reviewSchedule.reason.annualNotOnRecord',
    // nav item
    'nav.reviewSchedule',
  ];

  function getKeyPathValue(tree: LocaleTree, path: string): string | LocaleTree | undefined {
    return path.split('.').reduce<string | LocaleTree | undefined>((node, segment) => {
      if (node === undefined || typeof node === 'string') {
        return undefined;
      }
      return node[segment];
    }, tree);
  }

  it.each(REQUIRED_COMMUNITY_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_MAINTENANCE_COMPANY_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_USER_MAINTENANCE_COMPANY_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_INSPECTABLE_ELEMENT_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_CHECKLIST_QUESTION_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_REVIEW_TEMPLATE_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  // web-table-accessibility (EN-70): the list tables' hidden actions header.
  const REQUIRED_TABLE_KEY_PATHS = ['common.columnActions'];

  it.each(REQUIRED_TABLE_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  // web-locale-switch (design.md D8): the selector's accessible name.
  const REQUIRED_LANGUAGE_KEY_PATHS = ['language.label'];

  it.each(REQUIRED_LANGUAGE_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_REVIEW_SESSION_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_REVIEW_HISTORY_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_ELEMENT_HISTORY_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_MANAGER_CAPABILITY_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  // review-schedule design.md Decision 12 / user-admin-ui "The Capability
  // Toggle Label Names Every Surface It Gates": the exact wording, in each
  // locale, because this label is the only text a SYSTEM_ADMIN sees for the
  // capability.
  it.each([
    ['en', 'Can view every completed review and the review schedule of the installation'],
    [
      'es',
      'Puede ver todas las revisiones completadas y el calendario de revisiones de la instalación',
    ],
    [
      'ca',
      'Pot veure totes les revisions completades i el calendari de revisions de la instal·lació',
    ],
  ])(
    '%s users.edit.viewAllReviewsLabel names history and schedule exactly',
    (localeName, expected) => {
      const tree = locales[localeName as keyof typeof locales];
      const value = getKeyPathValue(tree, 'users.edit.viewAllReviewsLabel');
      expect(value).toBe(expected);
      expect(value).not.toBe('VIEW_ALL_REVIEWS');
    },
  );

  it.each(REQUIRED_NAV_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_ORGANIZATION_PROFILE_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_REVIEW_DOCUMENT_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  it.each(REQUIRED_REVIEW_SCHEDULE_KEY_PATHS)(
    'every locale defines a real (non-placeholder) value for %s',
    (keyPath) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath);
        expect(value, `${localeName} is missing "${keyPath}"`).toBeTypeOf('string');
        expect((value as string).length, `${localeName}."${keyPath}" is empty`).toBeGreaterThan(0);
        expect(
          value,
          `${localeName}."${keyPath}" looks like a placeholder (equals its own key path)`,
        ).not.toBe(keyPath);
      }
    },
  );

  // mapReasonToText passes these params; a translation that drops one would
  // render a reason sentence without its quarter or deadline.
  const REVIEW_SCHEDULE_REASON_PARAMS: Record<string, string[]> = {
    'reviewSchedule.reason.quarterMissed': ['quarter', 'year', 'deadline'],
    'reviewSchedule.reason.quarterDue': ['quarter', 'year', 'deadline'],
    'reviewSchedule.reason.annualOverdue': ['deadline'],
    'reviewSchedule.reason.annualDue': ['deadline'],
    'reviewSchedule.reason.annualNotOnRecord': ['deadline'],
  };

  it.each(Object.entries(REVIEW_SCHEDULE_REASON_PARAMS))(
    'every locale keeps the interpolation params of %s',
    (keyPath, params) => {
      for (const [localeName, tree] of Object.entries(locales)) {
        const value = getKeyPathValue(tree, keyPath) as string;
        for (const param of params) {
          expect(value, `${localeName}."${keyPath}" drops {{${param}}}`).toContain(`{{${param}}}`);
        }
      }
    },
  );

  // auth-live-user-check spec "Localized notice": exact wording per locale.
  it.each([
    ['en', 'Your session has ended. Please sign in again.'],
    ['es', 'Tu sesión ha terminado. Vuelve a iniciar sesión.'],
    ['ca', 'La teva sessió ha acabat. Torna a iniciar la sessió.'],
  ])('%s defines the exact auth.sessionEnded wording', (localeName, expected) => {
    expect(getKeyPathValue(locales[localeName], 'auth.sessionEnded')).toBe(expected);
  });

  // login-rate-limit spec "Localized rate-limited message": exact wording.
  it.each([
    ['en', 'Too many login attempts. Please try again later.'],
    ['es', 'Demasiados intentos de inicio de sesión. Vuelve a intentarlo más tarde.'],
    ['ca', "Massa intents d'inici de sessió. Torna-ho a provar més tard."],
  ])('%s defines the exact auth.loginRateLimited wording', (localeName, expected) => {
    expect(getKeyPathValue(locales[localeName], 'auth.loginRateLimited')).toBe(expected);
  });
});

// TD-61: deactivating a community representative or technician is
// reversible (spec community-admin-ui: the page reactivates a deactivated
// assignment), so its confirmation must not claim the action is permanent.
describe('assignment deactivation confirmations (TD-61)', () => {
  const cases = [
    {
      locale: 'en',
      tree: en,
      reversible: 'This can be reversed by reactivating them.',
      permanent: 'cannot be undone',
    },
    {
      locale: 'es',
      tree: es,
      reversible: 'Esta acción se puede revertir reactivándolo.',
      permanent: 'no se puede deshacer',
    },
    {
      locale: 'ca',
      tree: ca,
      reversible: 'Aquesta acció es pot revertir reactivant-lo.',
      permanent: 'no es pot desfer',
    },
  ];

  it.each(cases)(
    '$locale says the deactivation can be reversed',
    ({ tree, reversible, permanent }) => {
      for (const [key, message] of [
        ['representatives', tree.community.representatives.confirmMessage],
        ['technicians', tree.community.technicians.confirmMessage],
      ]) {
        expect(message, key).toContain(reversible);
        expect(message, key).not.toContain(permanent);
      }
    },
  );
});

// signer-name fresh review W-1: the key sets can match while a translation
// still names a different interpolation placeholder (for example `{{email}}`
// after the code started passing `signer`), which renders the placeholder
// literally. Every key must use the same `{{...}}` names in all three files.
function collectStrings(tree: LocaleTree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]): [string, string][] => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? [[path, value]] : collectStrings(value, path);
  });
}

function placeholdersOf(text: string): string[] {
  return [
    ...new Set([...text.matchAll(/\{\{\s*([\w.]+)\s*(?:,[^}]*)?\}\}/g)].map((m) => m[1])),
  ].sort();
}

describe('locale placeholder parity (en/es/ca)', () => {
  const byLocale = {
    en: new Map(collectStrings(en as LocaleTree)),
    es: new Map(collectStrings(es as LocaleTree)),
    ca: new Map(collectStrings(ca as LocaleTree)),
  };

  // EN-294: a formatted placeholder such as `{{count, number}}` is still a
  // placeholder named `count`; it must not slip past the comparison.
  it('reads the name of plain and formatted placeholders', () => {
    expect(
      placeholdersOf('{{date}} by {{ performer }}, {{count, number}} {{when, datetime}}'),
    ).toEqual(['count', 'date', 'performer', 'when']);
  });

  it.each(['es', 'ca'] as const)('%s uses the same placeholders as en for every key', (locale) => {
    const mismatches = [...byLocale.en].flatMap(([path, enText]) => {
      const other = byLocale[locale].get(path);
      if (other === undefined) {
        return [];
      }
      const expected = placeholdersOf(enText);
      const actual = placeholdersOf(other);
      return expected.join(',') === actual.join(',')
        ? []
        : [`${path}: en ${expected} vs ${actual}`];
    });

    expect(mismatches).toEqual([]);
  });
});
