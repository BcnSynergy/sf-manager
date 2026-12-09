import { Inject, Injectable } from '@nestjs/common';
import {
  FILE_STORAGE,
  type FileStorage,
} from '../../../../shared/application/ports/file-storage.port';
import type { OrganizationLogo } from '../../../organization-profile/application/ports/organization-logo.reader.port';
import { logoContentTypeForKey } from '../../../organization-profile/domain/organization-logo';
import type { Actor } from '../services/session-access.service';
import { ReviewHistoryAccessService } from '../services/review-history-access.service';

// organization-logo S8, review-document "The Document Carries the
// Organization Logo": the same scope gate as ReadReviewDocumentUseCase
// FIRST, so a caller who cannot open the document gets the same 404 and the
// logo is never read. label-snapshot S4, S5: serves the file at the key
// frozen on the session when it was completed, never the profile's current
// logo (uploads and removals keep every previous file). Resolves null when
// the session has no frozen logo or its file is gone.
@Injectable()
export class ReadReviewDocumentLogoUseCase {
  constructor(
    private readonly reviewHistoryAccessService: ReviewHistoryAccessService,
    @Inject(FILE_STORAGE)
    private readonly fileStorage: FileStorage,
  ) {}

  async execute(
    sessionId: string,
    actor: Actor,
  ): Promise<OrganizationLogo | null> {
    const session = await this.reviewHistoryAccessService.loadCompletedForActor(
      sessionId,
      actor,
    );
    const key = session.frozenLabels.letterheadLogoKey;
    const contentType = key ? logoContentTypeForKey(key) : null;
    if (!key || !contentType) return null;

    const content = await this.fileStorage.get(key);
    return content ? { content, contentType } : null;
  }
}
