import { Inject, Injectable } from '@nestjs/common';
import {
  FILE_STORAGE,
  type FileStorage,
} from '../../../../shared/application/ports/file-storage.port';
import {
  ID_GENERATOR,
  type IdGenerator,
} from '../../../../shared/application/ports/id-generator.port';
import {
  OWN_SIGNATURE_READER,
  type OwnSignatureReader,
} from '../../../reviewer-signature/application/ports/own-signature.reader.port';
import {
  INSPECTABLE_ELEMENT_REPOSITORY,
  type InspectableElementRepository,
} from '../../../inspectable-element/application/ports/inspectable-element.repository.port';
import {
  REVIEW_TEMPLATE_REPOSITORY,
  type ReviewTemplateRepository,
} from '../../../review-template/application/ports/review-template.repository.port';
import {
  ORGANIZATION_PROFILE_READER,
  type OrganizationProfileReader,
} from '../../../organization-profile/application/ports/organization-profile.reader.port';
import {
  REVIEW_DOCUMENT_NAME_DIRECTORY,
  type ReviewDocumentNameDirectory,
} from '../ports/review-document-name-directory.port';
import {
  USER_DIRECTORY,
  type UserDirectory,
} from '../ports/user-directory.port';
import { ActiveTemplateNotFoundError } from '../../domain/errors/active-template-not-found.error';
import { AnnualReviewNotAllowedError } from '../../domain/errors/annual-review-not-allowed.error';
import { NoActiveElementsError } from '../../domain/errors/no-active-elements.error';
import { ReviewSessionNotEditableError } from '../../domain/errors/review-session-not-editable.error';
import { PerformerNotFoundError } from '../../domain/errors/performer-not-found.error';
import { SignatureRequiredError } from '../../domain/errors/signature-required.error';
import { UnreviewedElementsWithoutReasonError } from '../../domain/errors/unreviewed-elements-without-reason.error';
import { computeUncoveredElements } from '../../domain/completion-coverage';
import { canPerformReview } from '../../domain/review-performer.policy';
import {
  REVIEW_SIGNATURE_DIRECTORY,
  type ReviewSession,
} from '../../domain/review-session.entity';
import {
  Actor,
  SessionAccessService,
} from '../services/session-access.service';
import {
  REVIEW_SESSION_REPOSITORY,
  type ReviewSessionLabelSnapshot,
  type ReviewSessionRepository,
} from '../ports/review-session.repository.port';

export interface CompleteReviewSessionResult {
  id: string;
  status: 'completed';
  completedAt: Date;
}

// spec.md "Complete a Session With Explained Gaps Only" + "Completed
// Sessions Are Immutable". design.md Decision 2: the required set is
// active elements of (community, elementType) MINUS elements that already
// have an entry — any entry, reviewed or unreviewed, counts as coverage
// (domain/completion-coverage.ts, Phase 3.9). Reached exclusively through
// SessionAccess (Decision 4, Layer 3); `session.complete()` (Decision 8) is
// the primary immutability enforcement, and `repository.complete()`'s own
// `WHERE status='draft'` is the concurrency backstop for a lost race.
// After the draft guard and before coverage, `canPerformReview` refuses an
// ANNUAL session to anyone but a technician (TD-57).
//
// reviewer-signature T2 (review-session-management "Completion Is the Signing
// Act"): after those checks, the performer's CURRENT signature is copied
// to a fresh session-owned key `review-signatures/<sessionId>-<id>.<ext>`
// (fresh per attempt, so a concurrent attempt that loses the race deletes
// only its own copy, never the one the winner recorded) and that key is
// recorded in the SAME write that completes the session, so replacing the
// signature later never alters a signed session. No signature (or a recorded
// file that is gone) rejects with SignatureRequiredError before anything is
// written. A lost race deletes the copy again; a thrown write keeps it
// (TD-55).
//
// signer-name S5: the performer's CURRENT full name is read just before the
// write and recorded in that same write, so a later rename never alters a
// completed session.
//
// label-snapshot S2: the letterhead, community name, company name, performer
// email are read at the same point (before the signature copy is written) and
// recorded in that same write, with the values the review document shows
// today. The entries' element labels are filled by the repository in that
// write, from the entries present then.
@Injectable()
export class CompleteReviewSessionUseCase {
  constructor(
    private readonly sessionAccess: SessionAccessService,
    @Inject(REVIEW_SESSION_REPOSITORY)
    private readonly sessionRepository: ReviewSessionRepository,
    @Inject(REVIEW_TEMPLATE_REPOSITORY)
    private readonly templateRepository: ReviewTemplateRepository,
    @Inject(INSPECTABLE_ELEMENT_REPOSITORY)
    private readonly elementRepository: InspectableElementRepository,
    @Inject(OWN_SIGNATURE_READER)
    private readonly signatureReader: OwnSignatureReader,
    @Inject(FILE_STORAGE)
    private readonly fileStorage: FileStorage,
    @Inject(ID_GENERATOR)
    private readonly idGenerator: IdGenerator,
    @Inject(USER_DIRECTORY)
    private readonly userDirectory: UserDirectory,
    @Inject(REVIEW_DOCUMENT_NAME_DIRECTORY)
    private readonly nameDirectory: ReviewDocumentNameDirectory,
    @Inject(ORGANIZATION_PROFILE_READER)
    private readonly profileReader: OrganizationProfileReader,
  ) {}

  async execute(
    sessionId: string,
    actor: Actor,
  ): Promise<CompleteReviewSessionResult> {
    // SessionAccess throws ReviewSessionNotFoundError for an unknown/
    // foreign/out-of-scope session BEFORE anything below runs.
    const session = await this.sessionAccess.loadForActor(sessionId, actor);

    // design.md Decision 8: the aggregate root's own guard is the primary
    // immutability enforcement — throws ReviewSessionNotEditableError when
    // `status !== 'draft'`, before the coverage check even runs (spec.md
    // "Reopening a completed session is rejected").
    session.complete();

    // design.md Decision 11: a session stores templateId only, never a
    // separate elementType column — the frozen snapshot is the only source
    // of it, mirroring RecordEntryUseCase/ResolveElementByCodeUseCase.
    const template = await this.templateRepository.findFrozenWithSnapshot(
      session.templateId,
    );
    if (!template) {
      throw new ActiveTemplateNotFoundError();
    }

    // Opening already refuses this; completing is the signing act, so a draft
    // that exists anyway must not become a signed annual review. Checked
    // before coverage: the performer cannot fix it by filling gaps.
    if (!canPerformReview(actor.role, template.frequency)) {
      throw new AnnualReviewNotAllowedError();
    }

    // design.md Decision 2: "active elements of (community, elementType)" —
    // deletedAt IS NULL AND deactivatedAt IS NULL, resolved by the
    // repository's own eligibility predicate (Decision 3), not re-derived
    // here.
    const activeElements =
      await this.elementRepository.findActiveByCommunityAndType(
        session.communityId,
        template.elementType,
      );

    // TD-73: opening refuses this too, but the elements may have been
    // decommissioned or deleted since.
    if (activeElements.length === 0) {
      throw new NoActiveElementsError();
    }

    const uncovered = computeUncoveredElements(activeElements, session.entries);
    if (uncovered.length > 0) {
      throw new UnreviewedElementsWithoutReasonError(
        uncovered.map((element) => element.code),
      );
    }

    const signature = await this.signatureReader.execute(actor.userId);
    if (!signature) {
      throw new SignatureRequiredError();
    }
    // signer-name S5: the name is read before anything is written, so a
    // session never completes without it.
    const performerName = await this.userDirectory.findFullNameById(
      actor.userId,
    );
    // Believed unreachable: the actor is an authenticated, active user, so
    // its row exists.
    if (performerName === null) {
      throw new PerformerNotFoundError(actor.userId);
    }
    const labels = await this.readLabels(session);
    const signatureKey = `${REVIEW_SIGNATURE_DIRECTORY}/${session.id}-${this.idGenerator.generate()}.${signature.extension}`;
    await this.fileStorage.put(signatureKey, signature.content);

    const completedAt = new Date();
    // A thrown write keeps the copy (TD-55): the UPDATE may have committed
    // with only its reply lost, so the session may record this key. The
    // orphan signature copy sweep deletes it if no session records it.
    const completed = await this.sessionRepository.complete(
      session.id,
      completedAt,
      signatureKey,
      performerName,
      labels,
    );
    if (!completed) {
      // Concurrency backstop (Decision 8): a lost race against another
      // mutation between the domain guard above and this write.
      await this.deleteCopyQuietly(signatureKey);
      throw new ReviewSessionNotEditableError();
    }

    return { id: session.id, status: 'completed', completedAt };
  }

  // The values the review document shows today: '' when a row is missing,
  // and a null company name when the session has no company. The entries'
  // element labels are filled by the repository inside the completing write.
  private async readLabels(
    session: ReviewSession,
  ): Promise<ReviewSessionLabelSnapshot> {
    const profile = await this.profileReader.get();
    const communityName =
      (await this.nameDirectory.findCommunityName(session.communityId)) ?? '';
    const maintenanceCompanyName = session.performedByCompanyId
      ? ((await this.nameDirectory.findMaintenanceCompanyName(
          session.performedByCompanyId,
        )) ?? '')
      : null;
    const emails = await this.userDirectory.findEmailsByIds([
      session.performedById,
    ]);
    return {
      letterhead: {
        name: profile.name,
        legalName: profile.legalName,
        taxId: profile.taxId,
        address: profile.address,
        phone: profile.phone,
        email: profile.email,
        logoKey: profile.logoAssetId,
      },
      communityName,
      maintenanceCompanyName,
      performerEmail: emails.get(session.performedById) ?? '',
    };
  }

  // The copy is unreferenced once the write lost the race: a failed delete
  // must not replace the error the caller is about to get.
  private async deleteCopyQuietly(key: string): Promise<void> {
    try {
      await this.fileStorage.delete(key);
    } catch {
      // Nothing references the key; the copy is harmless.
    }
  }
}
