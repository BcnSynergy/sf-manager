import { Inject, Injectable } from '@nestjs/common';
import type { ElementType, ReviewFrequency } from '@sf-manager/validation';
import {
  ORGANIZATION_PROFILE_READER,
  type OrganizationProfileReader,
} from '../../../organization-profile/application/ports/organization-profile.reader.port';
import {
  REVIEW_TEMPLATE_REPOSITORY,
  type ReviewTemplateRepository,
  type TemplateQuestionEntry,
} from '../../../review-template/application/ports/review-template.repository.port';
import type { ReviewSessionStatus } from '../../domain/review-session-status';
import { ActiveTemplateNotFoundError } from '../../domain/errors/active-template-not-found.error';
import type { Actor } from '../services/session-access.service';
import { ReviewHistoryAccessService } from '../services/review-history-access.service';
import {
  buildHistoryEntries,
  type ReadReviewHistoryEntry,
} from './review-history-entries';
import { compareDocumentEntries } from './review-document-entry-order';

// design.md Interfaces/Contracts. `ReviewDocumentEntry` only ADDS
// elementName/elementLocation to the history entry shape — it never
// widens or narrows the shared answers/observations contract
// (review-history-entries.ts), matching spec.md "The recorded record
// matches the history read-back ... in its entry set, answers,
// snapshotted wording and unreviewed reasons".
export interface ReviewDocumentEntry extends ReadReviewHistoryEntry {
  elementName: string | null; // null only when the id has no row
  elementLocation: string | null;
}

export interface ReadReviewDocumentResult {
  id: string;
  communityId: string;
  communityName: string;
  template: {
    name: string;
    elementType: ElementType;
    frequency: ReviewFrequency;
    version: number | null;
  };
  maintenanceCompanyName: string | null; // null = no company recorded
  performedById: string;
  performedByEmail: string;
  // signer-name: the performer's full name frozen when the session was
  // completed; null only when a session has none (the migration fills every
  // session completed earlier, so in practice only one completed by the
  // previous app version during a deploy).
  performedByName: string | null;
  status: ReviewSessionStatus;
  startedAt: Date;
  completedAt: Date | null;
  entries: ReviewDocumentEntry[];
  questions: TemplateQuestionEntry[];
  letterhead: {
    name: string;
    legalName: string;
    taxId: string;
    address: string;
    phone: string;
    email: string;
    hasLogo: boolean;
  };
  // reviewer-signature: whether the session has a signature copy; read it
  // from GET /review-history/:sessionId/document/signature. Never the key.
  hasSignature: boolean;
}

// design.md Decision 1: the scope gate FIRST, via the SAME
// ReviewHistoryAccessService.loadCompletedForActor the history read uses —
// its single throw site — so a rejected read (out of scope, nonexistent or
// draft) issues no template, name-directory, email or profile lookup at
// all (spec.md "A rejected read issues no name lookup"). Since
// label-snapshot the text labels come from the loaded session itself; the
// only other lookups are the template and the profile's logo flag.
//
// design.md "Entry enrichment and order": entries are sorted by
// `compareDocumentEntries` (code ascending, code-less last, ties by
// recordedAt then entry id) and each entry's answers by `answerOrder`
// (the frozen template's question order) — the history read still calls
// `buildHistoryEntries` with neither, so its output stays byte-identical.
@Injectable()
export class ReadReviewDocumentUseCase {
  constructor(
    private readonly reviewHistoryAccessService: ReviewHistoryAccessService,
    @Inject(REVIEW_TEMPLATE_REPOSITORY)
    private readonly templateRepository: ReviewTemplateRepository,
    @Inject(ORGANIZATION_PROFILE_READER)
    private readonly profileReader: OrganizationProfileReader,
  ) {}

  async execute(
    sessionId: string,
    actor: Actor,
  ): Promise<ReadReviewDocumentResult> {
    // Single throw site — nothing below runs for an out-of-scope,
    // nonexistent or draft session.
    const session = await this.reviewHistoryAccessService.loadCompletedForActor(
      sessionId,
      actor,
    );

    const template = await this.templateRepository.findFrozenWithSnapshot(
      session.templateId,
    );
    if (!template) {
      throw new ActiveTemplateNotFoundError();
    }

    // label-snapshot S5: every text label is the one frozen on the session
    // and its entries when it was completed — no live lookup, and no live
    // fallback for a NULL (the migration filled every completed session).
    const frozen = session.frozenLabels;

    // Sort a COPY — `session.entries` is never mutated (design.md "Entry
    // enrichment and order").
    const orderedEntries = [...session.entries].sort(compareDocumentEntries);
    const answerOrder = new Map(
      template.questions.map((question) => [
        question.questionId,
        question.order,
      ]),
    );
    const codeByElementId = new Map(
      orderedEntries.flatMap((entry): Array<[string, string]> =>
        entry.frozenLabels.code === null
          ? []
          : [[entry.inspectableElementId, entry.frozenLabels.code]],
      ),
    );
    // buildHistoryEntries keeps the given order one-to-one; pair each result
    // with its own source entry by element id (unique per session), never by
    // array position.
    const labelsByElementId = new Map(
      orderedEntries.map((entry) => [
        entry.inspectableElementId,
        entry.frozenLabels,
      ]),
    );
    const entries: ReviewDocumentEntry[] = buildHistoryEntries(
      orderedEntries,
      codeByElementId,
      answerOrder,
    ).map((entry) => ({
      ...entry,
      // An entry whose element had no row at completion has NULL labels
      // and keeps the neutral fallbacks (code, name, location null).
      elementName:
        labelsByElementId.get(entry.inspectableElementId)?.name ?? null,
      elementLocation:
        labelsByElementId.get(entry.inspectableElementId)?.location ?? null,
    }));

    // spec.md "A session without an attributed company has no company":
    // `null` when nothing was recorded; a recorded company whose name was
    // never frozen falls back to '' (design.md "Fallbacks and letterhead").
    const maintenanceCompanyName = session.performedByCompanyId
      ? (frozen.maintenanceCompanyName ?? '')
      : null;

    // label-snapshot T3: the logo is still read live (`hasLogo`); T3 switches
    // it to the session's frozen `letterheadLogoKey`.
    const profile = await this.profileReader.get();

    return {
      id: session.id,
      communityId: session.communityId,
      communityName: frozen.communityName ?? '',
      template: {
        name: template.name,
        elementType: template.elementType,
        frequency: template.frequency,
        version: template.version,
      },
      maintenanceCompanyName,
      performedById: session.performedById,
      performedByEmail: frozen.performerEmail ?? '',
      performedByName: session.performerName,
      status: session.status,
      startedAt: session.startedAt,
      completedAt: session.completedAt,
      entries,
      questions: template.questions,
      // spec.md "The document exposes only the letterhead fields" — never
      // the profile's `id`/`logoAssetId`; organization-logo S8 adds only
      // whether a logo exists.
      letterhead: {
        name: frozen.letterheadName ?? '',
        legalName: frozen.letterheadLegalName ?? '',
        taxId: frozen.letterheadTaxId ?? '',
        address: frozen.letterheadAddress ?? '',
        phone: frozen.letterheadPhone ?? '',
        email: frozen.letterheadEmail ?? '',
        hasLogo: profile.logoAssetId !== null,
      },
      hasSignature: session.signatureStorageKey !== null,
    };
  }
}
