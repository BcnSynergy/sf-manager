import { User } from '../../domain/user.entity';
import { ListDeactivatedUsersUseCase } from './list-deactivated-users.use-case';
import { InMemoryUserRepository } from './testing/in-memory-user.repository';

describe('ListDeactivatedUsersUseCase', () => {
  it('lists only deactivated users, oldest first, with the date and without the password hash', async () => {
    const repository = new InMemoryUserRepository();
    const seed = (id: string, deletedAt: Date | null) =>
      repository.seed(
        new User({
          id,
          email: `${id}@example.com`,
          fullName: `Name ${id}`,
          passwordHash: 'h',
          role: 'MANAGER',
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt,
        }),
      );
    const older = new Date('2026-01-01T00:00:00Z');
    const newer = new Date('2026-02-01T00:00:00Z');
    seed('newer', newer);
    seed('active', null);
    seed('older', older);

    const result = await new ListDeactivatedUsersUseCase(repository).execute();

    expect(result).toEqual([
      {
        id: 'older',
        email: 'older@example.com',
        fullName: 'Name older',
        role: 'MANAGER',
        deactivatedAt: older,
      },
      {
        id: 'newer',
        email: 'newer@example.com',
        fullName: 'Name newer',
        role: 'MANAGER',
        deactivatedAt: newer,
      },
    ]);
  });
});
