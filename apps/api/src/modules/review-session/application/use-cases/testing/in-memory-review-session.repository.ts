import { ElementReviewEntry } from '../../../domain/element-review-entry.entity';
import { ReviewSession } from '../../../domain/review-session.entity';
import { OpenDraftAlreadyExistsError } from '../../../domain/errors/open-draft-already-exists.error';
import { ReviewSessionNotFoundError } from '../../../domain/errors/review-session-not-found.error';
import {
  ElementReviewEntryRow,
  ReviewSessionLabelSnapshot,
  ReviewSessionRepository,
} from '../../ports/review-session.repository.port';

// review-history design.md Decision 3: same `completedAt DESC, id DESC`
// ordering as the Prisma adapter, and the same explicit empty-scope
// fail-closed behaviour — `communityIds = []` yields an empty list here
// exactly like Prisma's `{ in: [] }` compiles to a false predicate there.
// A plain module-level function, not a class method, so `.sort(...)` can
// reference it directly without an unbound-`this` lint concern.
function orderByCompletedHistory(a: ReviewSession, b: ReviewSession): number {
  const aCompletedAt = a.completedAt?.getTime() ?? 0;
  const bCompletedAt = b.completedAt?.getTime() ?? 0;
  if (aCompletedAt !== bCompletedAt) {
    return bCompletedAt - aCompletedAt;
  }
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

// Test double for ReviewSessionRepository (design.md Testing Strategy:
// in-memory fakes mirroring the shipped module shape, tasks.md 4.9). Keyed
// by id; also mirrors the hand-written partial unique index
// `ReviewSession_open_draft_key` on (communityId, templateId,
// performedById) WHERE status='draft' (design.md Interfaces/Contracts) —
// create() rejects a second open draft for the same triple exactly like
// PrismaReviewSessionRepository.create() will (P2002 ->
// OpenDraftAlreadyExistsError).
export class InMemoryReviewSessionRepository implements ReviewSessionRepository {
  private readonly sessionsById = new Map<string, ReviewSession>();
  // reviewer-signature T2: the session-owned signature copy recorded by
  // complete(); the aggregate does not carry it.
  private readonly signatureKeys = new Map<string, string>();

  // Test helper: the signature key complete() recorded, null when none.
  signatureStorageKeyOf(id: string): string | null {
    return this.signatureKeys.get(id) ?? null;
  }

  // Test helper: the performer name complete() recorded, null when none.
  performerNameOf(id: string): string | null {
    return this.sessionsById.get(id)?.performerName ?? null;
  }

  // label-snapshot S2: the label snapshot complete() recorded, null when none.
  private readonly labels = new Map<string, ReviewSessionLabelSnapshot>();

  // label-snapshot W-1: element identities complete() copies onto the entries
  // present at that moment (the Prisma adapter reads them from
  // InspectableElement); keyed by session id, then element id.
  private readonly elementIdentities = new Map<
    string,
    { code: string; name: string; location: string }
  >();
  private readonly entryLabels = new Map<
    string,
    Record<string, { code: string; name: string; location: string }>
  >();

  seedElementIdentity(
    elementId: string,
    identity: { code: string; name: string; location: string },
  ): void {
    this.elementIdentities.set(elementId, identity);
  }

  // Test helper: the element labels complete() recorded on the session's
  // entries, keyed by element id ({} when none).
  entryLabelsOf(
    id: string,
  ): Record<string, { code: string; name: string; location: string }> {
    return this.entryLabels.get(id) ?? {};
  }

  // Test helper: the labels complete() recorded, null when none.
  labelsOf(id: string): ReviewSessionLabelSnapshot | null {
    return this.labels.get(id) ?? null;
  }

  seed(session: ReviewSession): void {
    this.sessionsById.set(session.id, session);
  }

  // EN-164: lets InMemoryReviewPhotoRepository read a session's status
  // without a performer; undefined when the session does not exist.
  statusOf(id: string): ReviewSession['status'] | undefined {
    return this.sessionsById.get(id)?.status;
  }

  private openDraftKey(session: ReviewSession): string {
    return `${session.communityId}::${session.templateId}::${session.performedById}`;
  }

  create(session: ReviewSession): Promise<void> {
    if (session.status === 'draft') {
      const key = this.openDraftKey(session);
      const collision = [...this.sessionsById.values()].some(
        (existing) =>
          existing.status === 'draft' && this.openDraftKey(existing) === key,
      );
      if (collision) {
        return Promise.reject(new OpenDraftAlreadyExistsError());
      }
    }
    this.sessionsById.set(session.id, session);
    return Promise.resolve();
  }

  findByIdForPerformer(
    id: string,
    performedById: string,
  ): Promise<ReviewSession | null> {
    const session = this.sessionsById.get(id);
    if (!session || session.performedById !== performedById) {
      return Promise.resolve(null);
    }
    return Promise.resolve(session);
  }

  findDraftsByPerformer(performedById: string): Promise<ReviewSession[]> {
    return Promise.resolve(
      [...this.sessionsById.values()].filter(
        (session) =>
          session.performedById === performedById && session.status === 'draft',
      ),
    );
  }

  // `entry.answers` is the single source of truth (review finding #C), and
  // so is `entry.reviewSessionId` (Phase 5 follow-up — no separate
  // `sessionId` parameter either). `session.recordEntry(entry)` stores the
  // entry as-is. Rejects with ReviewSessionNotFoundError for an unknown
  // sessionId instead of silently no-op-ing, matching
  // PrismaReviewSessionRepository's mapped FK-violation behaviour.
  //
  // Fresh-context review finding M1: explicit `status !== 'draft'` guard
  // mirroring complete() below — `false` is the concurrency backstop's
  // mapped result (PrismaReviewSessionRepository's own `WHERE
  // status='draft'` guard), not a domain-guard throw. A fresh lookup here
  // (rather than reusing a caller-held aggregate reference) is what lets
  // this fake observe a concurrent complete() that already replaced the map
  // entry; after a concurrent discard (the photo fake's
  // discardDraftWithPhotoKeys) the entry is gone and this rejects with
  // ReviewSessionNotFoundError instead.
  upsertEntry(entry: ElementReviewEntry): Promise<boolean> {
    const session = this.sessionsById.get(entry.reviewSessionId);
    if (!session) {
      return Promise.reject(new ReviewSessionNotFoundError());
    }
    if (session.status !== 'draft') {
      return Promise.resolve(false);
    }
    session.recordEntry(entry);
    return Promise.resolve(true);
  }

  complete(
    id: string,
    at: Date,
    signatureStorageKey: string,
    performerName: string,
    labels: ReviewSessionLabelSnapshot,
  ): Promise<boolean> {
    const session = this.sessionsById.get(id);
    if (!session || session.status !== 'draft') {
      return Promise.resolve(false);
    }
    this.signatureKeys.set(id, signatureStorageKey);
    this.labels.set(id, labels);
    const entryLabels: Record<
      string,
      { code: string; name: string; location: string }
    > = {};
    for (const entry of session.entries) {
      const identity = this.elementIdentities.get(entry.inspectableElementId);
      if (identity) {
        entryLabels[entry.inspectableElementId] = { ...identity };
      }
    }
    this.entryLabels.set(id, entryLabels);
    this.sessionsById.set(
      id,
      new ReviewSession({
        id: session.id,
        communityId: session.communityId,
        templateId: session.templateId,
        performedById: session.performedById,
        status: 'completed',
        startedAt: session.startedAt,
        completedAt: at,
        // review-history-company-scope/design.md Decision 1: complete()
        // NEVER writes performedByCompanyId — carried over unchanged from
        // the pre-completion session, exactly like PrismaReviewSessionRepository
        // .complete()'s UPDATE (which has no such column in its SET clause).
        performedByCompanyId: session.performedByCompanyId,
        signatureStorageKey,
        performerName,
        // label-snapshot: the document read takes the frozen labels from the
        // aggregate, so complete() puts them on it like the Prisma adapter's
        // columns (an entry whose element has no seeded identity keeps NULL
        // labels, like an element with no row).
        frozenLabels: {
          letterheadName: labels.letterhead.name,
          letterheadLegalName: labels.letterhead.legalName,
          letterheadTaxId: labels.letterhead.taxId,
          letterheadAddress: labels.letterhead.address,
          letterheadPhone: labels.letterhead.phone,
          letterheadEmail: labels.letterhead.email,
          letterheadLogoKey: labels.letterhead.logoKey,
          communityName: labels.communityName,
          maintenanceCompanyName: labels.maintenanceCompanyName,
          performerEmail: labels.performerEmail,
        },
        entries: session.entries.map((entry) =>
          withFrozenLabels(entry, entryLabels[entry.inspectableElementId]),
        ),
      }),
    );
    return Promise.resolve(true);
  }

  // Both read the key on the session, whether seeded or written by
  // complete().
  findReferencedSignatureStorageKeys(
    storageKeys: string[],
  ): Promise<Set<string>> {
    const referenced = new Set(this.signatureStorageKeys());
    return Promise.resolve(
      new Set(storageKeys.filter((key) => referenced.has(key))),
    );
  }

  hasAnySignedSession(): Promise<boolean> {
    return Promise.resolve(this.signatureStorageKeys().length > 0);
  }

  private signatureStorageKeys(): string[] {
    return [...this.sessionsById.values()]
      .map((session) => session.signatureStorageKey)
      .filter((key): key is string => key !== null);
  }

  // Test helper, not on the port (EN-224): InMemoryReviewPhotoRepository's
  // discardDraftWithPhotoKeys checks the draft status, then deletes the
  // session through this.
  deleteSession(id: string): void {
    this.sessionsById.delete(id);
  }

  findCompletedInCommunities(
    communityIds: readonly string[],
  ): Promise<ReviewSession[]> {
    const communityIdSet = new Set(communityIds);
    return Promise.resolve(
      [...this.sessionsById.values()]
        .filter(
          (session) =>
            session.status === 'completed' &&
            communityIdSet.has(session.communityId),
        )
        .sort(orderByCompletedHistory),
    );
  }

  findCompletedByIdInCommunities(
    id: string,
    communityIds: readonly string[],
  ): Promise<ReviewSession | null> {
    const session = this.sessionsById.get(id);
    if (
      !session ||
      session.status !== 'completed' ||
      !communityIds.includes(session.communityId)
    ) {
      return Promise.resolve(null);
    }
    return Promise.resolve(session);
  }

  // review-history-company-scope/design.md Decision 6/7: the technician's
  // replacement pair — own completed sessions, unconditionally, no
  // community conjunct at all.
  findCompletedForPerformer(performedById: string): Promise<ReviewSession[]> {
    return Promise.resolve(
      [...this.sessionsById.values()]
        .filter(
          (session) =>
            session.status === 'completed' &&
            session.performedById === performedById,
        )
        .sort(orderByCompletedHistory),
    );
  }

  findCompletedByIdForPerformer(
    id: string,
    performedById: string,
  ): Promise<ReviewSession | null> {
    const session = this.sessionsById.get(id);
    if (
      !session ||
      session.status !== 'completed' ||
      session.performedById !== performedById
    ) {
      return Promise.resolve(null);
    }
    return Promise.resolve(session);
  }

  // review-history-company-scope/design.md Decision 3/4/6/9: the manager's
  // company-wide pair — `performedByCompanyId` equality plus `completed`,
  // no other conjunct.
  findCompletedForCompany(companyId: string): Promise<ReviewSession[]> {
    return Promise.resolve(
      [...this.sessionsById.values()]
        .filter(
          (session) =>
            session.status === 'completed' &&
            session.performedByCompanyId === companyId,
        )
        .sort(orderByCompletedHistory),
    );
  }

  findCompletedByIdForCompany(
    id: string,
    companyId: string,
  ): Promise<ReviewSession | null> {
    const session = this.sessionsById.get(id);
    if (
      !session ||
      session.status !== 'completed' ||
      session.performedByCompanyId !== companyId
    ) {
      return Promise.resolve(null);
    }
    return Promise.resolve(session);
  }

  // review-history-admin-scope design.md Decision 1/2: the SYSTEM_ADMIN's
  // unscoped pair — every completed session, no narrowing of any kind
  // (not even a deactivated/soft-deleted community or company, which this
  // fake has no liveness state to filter by anyway).
  findCompletedAcrossInstallation(): Promise<ReviewSession[]> {
    return Promise.resolve(
      [...this.sessionsById.values()]
        .filter((session) => session.status === 'completed')
        .sort(orderByCompletedHistory),
    );
  }

  findCompletedByIdAcrossInstallation(
    id: string,
  ): Promise<ReviewSession | null> {
    const session = this.sessionsById.get(id);
    if (!session || session.status !== 'completed') {
      return Promise.resolve(null);
    }
    return Promise.resolve(session);
  }

  // review-history-per-element design.md Decision 1/2: mirrors the Prisma
  // adapter's entry-first shape without actually needing two passes here —
  // this fake iterates completed sessions directly and flattens their
  // matching entry for `elementId`, `sessionPredicate` carrying the same
  // scope conjunct each Prisma method's `sessionScope` argument does.
  private completedEntriesForElement(
    elementId: string,
    sessionPredicate: (session: ReviewSession) => boolean,
  ): ElementReviewEntryRow[] {
    const rows: ElementReviewEntryRow[] = [];
    for (const session of this.sessionsById.values()) {
      if (
        session.status !== 'completed' ||
        !session.completedAt ||
        !sessionPredicate(session)
      ) {
        continue;
      }
      const entry = session.entries.find(
        (candidate) => candidate.inspectableElementId === elementId,
      );
      if (!entry) {
        continue;
      }
      rows.push({
        entryId: entry.id,
        reviewSessionId: session.id,
        performedById: session.performedById,
        performerName: session.performerName,
        completedAt: session.completedAt,
        recordedAt: entry.recordedAt,
        observations: entry.observations,
      });
    }
    return rows;
  }

  findCompletedEntriesForElementForPerformer(
    elementId: string,
    performedById: string,
  ): Promise<ElementReviewEntryRow[]> {
    return Promise.resolve(
      this.completedEntriesForElement(
        elementId,
        (session) => session.performedById === performedById,
      ),
    );
  }

  // `communityIds = []` yields no `Set` membership matches — mirrors
  // Prisma's `{ in: [] }` false predicate explicitly, since this fake has no
  // Prisma runtime to rely on for that behaviour.
  findCompletedEntriesForElementInCommunities(
    elementId: string,
    communityIds: readonly string[],
  ): Promise<ElementReviewEntryRow[]> {
    const communityIdSet = new Set(communityIds);
    return Promise.resolve(
      this.completedEntriesForElement(elementId, (session) =>
        communityIdSet.has(session.communityId),
      ),
    );
  }

  findCompletedEntriesForElementForCompany(
    elementId: string,
    companyId: string,
  ): Promise<ElementReviewEntryRow[]> {
    return Promise.resolve(
      this.completedEntriesForElement(
        elementId,
        (session) => session.performedByCompanyId === companyId,
      ),
    );
  }

  findCompletedEntriesForElementAcrossInstallation(
    elementId: string,
  ): Promise<ElementReviewEntryRow[]> {
    return Promise.resolve(
      this.completedEntriesForElement(elementId, () => true),
    );
  }
}

function withFrozenLabels(
  entry: ElementReviewEntry,
  identity: { code: string; name: string; location: string } | undefined,
): ElementReviewEntry {
  const frozenLabels = {
    code: identity?.code ?? null,
    name: identity?.name ?? null,
    location: identity?.location ?? null,
  };
  return entry.observations !== null
    ? ElementReviewEntry.unreviewed({
        id: entry.id,
        reviewSessionId: entry.reviewSessionId,
        inspectableElementId: entry.inspectableElementId,
        observations: entry.observations,
        recordedAt: entry.recordedAt,
        frozenLabels,
      })
    : ElementReviewEntry.reviewed({
        id: entry.id,
        reviewSessionId: entry.reviewSessionId,
        inspectableElementId: entry.inspectableElementId,
        answers: [...entry.answers],
        recordedAt: entry.recordedAt,
        frozenLabels,
      });
}
