import { Inject, Injectable } from '@nestjs/common';
import {
  CLOCK,
  type Clock,
} from '../../../../shared/application/ports/clock.port';
import {
  ID_GENERATOR,
  type IdGenerator,
} from '../../../../shared/application/ports/id-generator.port';
import { RefreshRejectedError } from '../../domain/refresh-rejected.error';
import {
  OPAQUE_TOKEN_GENERATOR,
  type OpaqueTokenGenerator,
} from '../ports/opaque-token-generator.port';
import {
  REFRESH_TOKEN_STORE,
  type FoundRefreshToken,
  type NewRefreshToken,
  type RefreshTokenStore,
  type StoredRefreshToken,
} from '../ports/refresh-token-store.port';
import {
  REFRESH_TOKEN_POLICY,
  type RefreshTokenPolicy,
} from './refresh-token-policy';

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export interface RotatedRefreshToken extends IssuedRefreshToken {
  userId: string;
}

// A refresh family is the session: its id goes into every access token
// issued for it (the `sid` claim), so revoking the family also invalidates
// those access tokens (EN-174).
export interface StartedRefreshSession extends IssuedRefreshToken {
  sessionId: string;
}

export interface RefreshSessionOwner {
  userId: string;
  sessionId: string;
}

// TD-5 (ADR-011 Decision 4): refresh-token families. A login starts a family;
// each refresh consumes the presented token and issues the next one in the
// same family. A consumed token presented again after the grace window is
// treated as stolen and kills the whole family (reuse detection).
@Injectable()
export class RefreshSessionsService {
  constructor(
    @Inject(REFRESH_TOKEN_STORE) private readonly store: RefreshTokenStore,
    @Inject(OPAQUE_TOKEN_GENERATOR)
    private readonly tokens: OpaqueTokenGenerator,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(REFRESH_TOKEN_POLICY) private readonly policy: RefreshTokenPolicy,
  ) {}

  async start(userId: string): Promise<StartedRefreshSession> {
    const now = this.clock.now();
    const familyId = this.ids.generate();
    const familyExpiresAt = new Date(now.getTime() + this.policy.absoluteTtlMs);
    const issued = await this.issue({ userId, familyId, familyExpiresAt }, now);
    return { ...issued, sessionId: familyId };
  }

  async rotate(token: string): Promise<RotatedRefreshToken> {
    const now = this.clock.now();
    const stored = await this.findLive(token, now);
    if (stored.expiresAt.getTime() <= now.getTime()) {
      throw new RefreshRejectedError('expired');
    }
    // A token consumed a moment ago (or by a request that wins the race right
    // now) gets one grace exchange, for two tabs refreshing at once. Once it
    // is spent, further attempts inside the window are turned away without
    // revoking: a replayed token cannot mint more siblings, and a third tab
    // does not log the user out everywhere. Outside the window it is reuse.
    // Each exchange consumes and stores the successor atomically, so a lost
    // attempt stores nothing and a failed store consumes nothing.
    const issued = this.successorOf(stored, now);
    let won = false;
    if (stored.rotatedAt === null) {
      won = await this.store.exchange(
        stored.id,
        'rotation',
        now,
        issued.record,
      );
    }
    // Consumed already (by an earlier request or by the one that just beat
    // us): only the grace exchange is left, and none in strict mode.
    if (!won && this.policy.reuseGraceMs > 0) {
      won = await this.store.exchange(stored.id, 'grace', now, issued.record);
    }
    if (!won) {
      // EN-137: both exchanges also fail when the family was revoked after
      // the lookup (for example by a logout). That is a revocation, not a
      // lost race, and the cookie must go.
      if (await this.store.isFamilyEnded(stored.familyId)) {
        throw new RefreshRejectedError('revoked');
      }
      throw new RefreshRejectedError('superseded');
    }
    return { ...issued.result, userId: stored.userId };
  }

  // EN-138: the token's user and session, without consuming it, so a caller
  // can refuse a token whose session is over (or that never existed) before
  // doing work for it (reading the user, signing). Like rotate(), it revokes
  // the family of a token reused after the grace window. An expired or
  // grace-spent token passes, because its session may still be live: the
  // caller MUST read the user first, to revoke the session of a deleted one
  // (spec "Live user"). rotate() refuses those tokens and decides races.
  async check(token: string): Promise<RefreshSessionOwner> {
    const stored = await this.findLive(token, this.clock.now());
    return { userId: stored.userId, sessionId: stored.familyId };
  }

  // Logout: kills the family of the presented token. Unknown tokens are
  // ignored, so logging out twice is harmless; the result says whether the
  // token was one of ours.
  async revoke(token: string): Promise<boolean> {
    const stored = await this.store.findByHash(this.tokens.hash(token));
    if (!stored) {
      return false;
    }
    await this.store.revokeFamily(stored.familyId, this.clock.now());
    return true;
  }

  // Logout with only an access token: kills the session it names (EN-174).
  // An unknown or already revoked session changes nothing.
  async revokeSession(sessionId: string): Promise<void> {
    await this.store.revokeFamily(sessionId, this.clock.now());
  }

  // Whether the session an access token names is over: ended (logout, reuse
  // detection or a deleted user) or already deleted after its absolute
  // expiry. AuthenticatedGuard asks on every request.
  isSessionEnded(sessionId: string): Promise<boolean> {
    return this.store.isFamilyEnded(sessionId);
  }

  async deleteExpired(): Promise<void> {
    await this.store.deleteExpired(this.clock.now());
  }

  // The token, unless it is unknown, revoked or reused: the refusals check()
  // and rotate() share, each of which leaves no live session behind. Reuse is
  // checked here, before rotate() checks expiry: an old stolen token still
  // kills the family, even when it could no longer be exchanged itself.
  private async findLive(token: string, now: Date): Promise<FoundRefreshToken> {
    const stored = await this.store.findByHash(this.tokens.hash(token));
    if (!stored) {
      throw new RefreshRejectedError('unknown');
    }
    if (stored.familyRevoked) {
      throw new RefreshRejectedError('revoked');
    }
    if (stored.rotatedAt !== null && !this.withinGrace(stored.rotatedAt, now)) {
      await this.store.revokeFamily(stored.familyId, now);
      throw new RefreshRejectedError('reused');
    }
    return stored;
  }

  // Strict mode (zero grace) has no window at all, not even within the same
  // millisecond.
  private withinGrace(rotatedAt: Date, now: Date): boolean {
    return (
      this.policy.reuseGraceMs > 0 &&
      now.getTime() - rotatedAt.getTime() <= this.policy.reuseGraceMs
    );
  }

  private async issue(
    family: Pick<StoredRefreshToken, 'userId' | 'familyId' | 'familyExpiresAt'>,
    now: Date,
  ): Promise<IssuedRefreshToken> {
    const { record, result } = this.successorOf(family, now);
    await this.store.create(record);
    return result;
  }

  private successorOf(
    family: Pick<StoredRefreshToken, 'userId' | 'familyId' | 'familyExpiresAt'>,
    now: Date,
  ): { record: NewRefreshToken; result: IssuedRefreshToken } {
    const token = this.tokens.generate();
    const idleExpiry = now.getTime() + this.policy.idleTtlMs;
    const expiresAt = new Date(
      Math.min(idleExpiry, family.familyExpiresAt.getTime()),
    );
    return {
      record: {
        id: this.ids.generate(),
        tokenHash: this.tokens.hash(token),
        familyId: family.familyId,
        userId: family.userId,
        createdAt: now,
        expiresAt,
        familyExpiresAt: family.familyExpiresAt,
      },
      result: { token, expiresAt },
    };
  }
}
