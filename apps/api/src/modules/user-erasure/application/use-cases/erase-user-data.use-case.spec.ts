import { Logger } from '@nestjs/common';
import { FixedClock } from '../../../../shared/testing/fixed-clock';
import { InMemoryFileStorage } from '../../../../shared/testing/in-memory-file-storage';
import { UserNotFoundError } from '../../../users/domain/errors/user-not-found.error';
import type { UserDataEraser } from '../ports/user-data-eraser.port';
import { EraseUserDataUseCase } from './erase-user-data.use-case';

const NOW = new Date('2026-12-26T10:00:00Z');
const USER_ID = '00000000-0000-7000-8000-000000000001';

describe('EraseUserDataUseCase', () => {
  let storage: InMemoryFileStorage;

  const useCaseWith = (eraser: UserDataEraser) =>
    new EraseUserDataUseCase(eraser, storage, new FixedClock(NOW));

  beforeEach(async () => {
    storage = new InMemoryFileStorage();
    await storage.put('signatures/a.png', Buffer.from('a'));
    await storage.put('review-photos/b.jpg', Buffer.from('b'));
    await storage.put('review-signatures/c.png', Buffer.from('c'));
  });

  afterEach(() => jest.restoreAllMocks());

  it('erases at the current instant and deletes only the files the erasure returns', async () => {
    const erase = jest
      .fn()
      .mockResolvedValue(['signatures/a.png', 'review-photos/b.jpg']);

    await useCaseWith({ erase }).execute(USER_ID);

    expect(erase).toHaveBeenCalledWith(USER_ID, NOW);
    await expect(storage.get('signatures/a.png')).resolves.toBeNull();
    await expect(storage.get('review-photos/b.jpg')).resolves.toBeNull();
    await expect(
      storage.get('review-signatures/c.png'),
    ).resolves.not.toBeNull();
  });

  it('rejects when there is no deactivated user to erase and deletes no file', async () => {
    const deleteFile = jest.spyOn(storage, 'delete');

    await expect(
      useCaseWith({ erase: () => Promise.resolve(null) }).execute(USER_ID),
    ).rejects.toBeInstanceOf(UserNotFoundError);

    expect(deleteFile).not.toHaveBeenCalled();
  });

  it('logs a file it cannot delete, still deletes the others and does not fail', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const realDelete = storage.delete.bind(storage) as (
      key: string,
    ) => Promise<void>;
    jest
      .spyOn(storage, 'delete')
      .mockImplementation((key) =>
        key === 'signatures/a.png'
          ? Promise.reject(new Error('disk'))
          : realDelete(key),
      );

    await useCaseWith({
      erase: () => Promise.resolve(['signatures/a.png', 'review-photos/b.jpg']),
    }).execute(USER_ID);

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('signatures/a.png'),
    );
    await expect(storage.get('review-photos/b.jpg')).resolves.toBeNull();
  });
});
