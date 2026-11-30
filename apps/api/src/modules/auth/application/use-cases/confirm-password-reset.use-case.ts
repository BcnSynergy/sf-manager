import { Inject, Injectable } from '@nestjs/common';
import {
  CLOCK,
  type Clock,
} from '../../../../shared/application/ports/clock.port';
import {
  PASSWORD_HASHER,
  type PasswordHasher,
} from '../../../../shared/application/ports/password-hasher.port';
import { PlainPassword } from '../../../users/domain/password';
import { InvalidResetTokenError } from '../../domain/invalid-reset-token.error';
import {
  OPAQUE_TOKEN_GENERATOR,
  type OpaqueTokenGenerator,
} from '../ports/opaque-token-generator.port';
import {
  PASSWORD_RESET_TOKEN_STORE,
  type PasswordResetTokenStore,
} from '../ports/password-reset-token-store.port';
import {
  REFRESH_TOKEN_STORE,
  type RefreshTokenStore,
} from '../ports/refresh-token-store.port';

export interface ConfirmPasswordResetInput {
  token: string;
  password: string;
}

// password-reset S4, S5. The password policy runs first (a weak password
// throws WeakPasswordError and leaves the link usable). Then the store
// consumes the token, replaces the hash and ends every session of the user
// in one all-or-nothing step (EN-196): a failure leaves the link usable and
// nothing changed. A second revocation after that step ends the sessions of
// logins with the old password that committed meanwhile. The new password is
// hashed before the step, so an invalid link also costs one hash; the
// per-client-key limit on this endpoint bounds that.
@Injectable()
export class ConfirmPasswordResetUseCase {
  constructor(
    @Inject(PASSWORD_RESET_TOKEN_STORE)
    private readonly resetTokens: PasswordResetTokenStore,
    @Inject(REFRESH_TOKEN_STORE) private readonly sessions: RefreshTokenStore,
    @Inject(OPAQUE_TOKEN_GENERATOR)
    private readonly tokens: OpaqueTokenGenerator,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: ConfirmPasswordResetInput): Promise<void> {
    const password = PlainPassword.create(input.password);
    const now = this.clock.now();

    const passwordHash = await this.hasher.hash(password.value);
    // A soft-deleted user's link is refused like any other (ADR-010).
    const completed = await this.resetTokens.completeReset({
      tokenHash: this.tokens.hash(input.token),
      passwordHash,
      now,
    });
    if (!completed) {
      throw new InvalidResetTokenError();
    }
    // A login with the old password that commits after the store's own
    // revocation would keep its session; a second revocation ends it.
    await this.sessions.revokeAllForUser(completed.userId, this.clock.now());

    // Opportunistic housekeeping: never gates the reset.
    try {
      await this.resetTokens.deleteExpired(now);
    } catch {
      // swallow: stale rows linger a bit longer, which is harmless.
    }
  }
}
