import { Inject, Injectable } from '@nestjs/common';
import { Role } from '../../domain/role';
import {
  USER_REPOSITORY,
  type UserRepository,
} from '../ports/user.repository.port';

export interface DeactivatedUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  deactivatedAt: Date;
}

// TD-63: the users whose personal data can still be erased.
@Injectable()
export class ListDeactivatedUsersUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepository: UserRepository,
  ) {}

  async execute(): Promise<DeactivatedUser[]> {
    const users = await this.userRepository.findDeactivated();
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      // findDeactivated() returns only users with a deletedAt.
      deactivatedAt: user.deletedAt as Date,
    }));
  }
}
