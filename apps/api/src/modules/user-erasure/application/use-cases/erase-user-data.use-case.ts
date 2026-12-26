import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CLOCK,
  type Clock,
} from '../../../../shared/application/ports/clock.port';
import {
  FILE_STORAGE,
  type FileStorage,
} from '../../../../shared/application/ports/file-storage.port';
import { UserNotFoundError } from '../../../users/domain/errors/user-not-found.error';
import {
  USER_DATA_ERASER,
  type UserDataEraser,
} from '../ports/user-data-eraser.port';

// TD-63, user-management "Erase the Personal Data of a Deactivated User".
@Injectable()
export class EraseUserDataUseCase {
  private readonly logger = new Logger(EraseUserDataUseCase.name);

  constructor(
    @Inject(USER_DATA_ERASER) private readonly eraser: UserDataEraser,
    @Inject(FILE_STORAGE) private readonly fileStorage: FileStorage,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(userId: string): Promise<void> {
    const fileKeys = await this.eraser.erase(userId, this.clock.now());
    if (fileKeys === null) {
      throw new UserNotFoundError();
    }

    // The erasure is committed and cannot be repeated for this user, so a
    // file that cannot be deleted is logged as an error. The orphan file
    // sweeps try it again, except when no signature or photo row is left.
    for (const key of fileKeys) {
      try {
        await this.fileStorage.delete(key);
      } catch (error) {
        this.logger.error(
          `Could not delete file ${key} of an erased user: ${(error as Error).message}`,
        );
      }
    }
  }
}
