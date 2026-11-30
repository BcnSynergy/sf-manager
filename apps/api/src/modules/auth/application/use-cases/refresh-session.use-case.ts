import { Inject, Injectable } from '@nestjs/common';
import {
  USER_REPOSITORY,
  type UserRepository,
} from '../../../users/application/ports/user.repository.port';
import type { Role } from '../../../users/domain/role';
import { RefreshRejectedError } from '../../domain/refresh-rejected.error';
import { TOKEN_ISSUER, type TokenIssuer } from '../ports/token-issuer.port';
import {
  type IssuedRefreshToken,
  RefreshSessionsService,
} from '../services/refresh-sessions.service';

export interface RefreshSessionResult {
  user: { id: string; email: string; role: Role };
  accessToken: string;
  refreshToken: IssuedRefreshToken;
}

// TD-5 S3, S6: exchanges a refresh token for a new access token and the next
// refresh token. The user is read live (as AuthenticatedGuard does), so a
// deleted user cannot refresh and a changed role is in the new token. Every
// step that can fail (reading the user, signing) runs before the rotation
// commits, so a failure leaves the presented token unconsumed and a retry is
// a normal refresh, not a reuse. check() refuses a token whose session is
// over (unknown, revoked, reused) before any of that work (EN-138). Any
// other token gets its user read, even one rotate() will refuse (expired,
// grace spent), so a deleted user's live session is revoked. rotate() decides
// expiry and races, so the access token signed before it MUST NOT be
// returned or used unless rotate() succeeds.
@Injectable()
export class RefreshSessionUseCase {
  constructor(
    private readonly refreshSessions: RefreshSessionsService,
    @Inject(USER_REPOSITORY) private readonly userRepository: UserRepository,
    @Inject(TOKEN_ISSUER) private readonly tokenIssuer: TokenIssuer,
  ) {}

  async execute(refreshToken: string): Promise<RefreshSessionResult> {
    const owner = await this.refreshSessions.check(refreshToken);
    const user = await this.userRepository.findById(owner.userId);
    if (!user) {
      await this.refreshSessions.revoke(refreshToken);
      throw new RefreshRejectedError('revoked');
    }
    // Rotation keeps the family, so the new access token names the same
    // session (EN-174).
    const accessToken = await this.tokenIssuer.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      sid: owner.sessionId,
    });
    const rotated = await this.refreshSessions.rotate(refreshToken);
    return {
      user: { id: user.id, email: user.email, role: user.role },
      accessToken,
      refreshToken: { token: rotated.token, expiresAt: rotated.expiresAt },
    };
  }
}
