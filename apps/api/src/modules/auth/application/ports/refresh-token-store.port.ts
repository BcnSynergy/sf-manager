// TD-5 (ADR-011 Decision 4): persistence for rotating refresh tokens. One
// record per issued token; a login starts a family and every refresh adds the
// next token to it. Only the hash of the opaque token is ever stored.
export interface StoredRefreshToken {
  id: string;
  tokenHash: string;
  familyId: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  familyExpiresAt: Date;
  rotatedAt: Date | null;
  // The one grace exchange a consumed token allows (two tabs refreshing at once).
  graceUsedAt: Date | null;
  revokedAt: Date | null;
}

export type NewRefreshToken = Omit<
  StoredRefreshToken,
  'rotatedAt' | 'graceUsedAt' | 'revokedAt'
>;

export interface FoundRefreshToken extends StoredRefreshToken {
  // True when any token of the family is revoked. Revocation is a family
  // state: a token a racing refresh adds after the revoke is dead too.
  familyRevoked: boolean;
}

export type RefreshExchangeKind = 'rotation' | 'grace';

export interface RefreshTokenStore {
  create(token: NewRefreshToken): Promise<void>;

  findByHash(tokenHash: string): Promise<FoundRefreshToken | null>;

  // Atomic exchange, in one transaction: consumes the token (kind
  // 'rotation' sets rotatedAt, 'grace' sets graceUsedAt, each only if still
  // null) and, only when that wins, stores the successor. Returns false and
  // stores nothing when another request got there first or the token has
  // been revoked meanwhile (for example by a logout); the caller tells the
  // two apart. If storing the successor fails, the consume is rolled back.
  exchange(
    id: string,
    kind: RefreshExchangeKind,
    at: Date,
    successor: NewRefreshToken,
  ): Promise<boolean>;

  // Revokes every token of the family that is not revoked yet.
  revokeFamily(familyId: string, at: Date): Promise<void>;

  // password-reset S5: revokes every token of every family of the user that
  // is not revoked yet, so all their sessions end (their access tokens stop
  // working too: they name a family).
  revokeAllForUser(userId: string, at: Date): Promise<void>;

  // True when the family is over: any of its tokens is revoked, or none is
  // left (deleteExpired removed it after its absolute expiry, or it never
  // existed). EN-174: an access token carries its family as the session id,
  // and every such id named a family when the token was signed.
  isFamilyEnded(familyId: string): Promise<boolean>;

  // Deletes the tokens of families past their absolute expiry. Consumed
  // tokens are kept until then, so a late reuse is still recognised.
  deleteExpired(now: Date): Promise<void>;
}

export const REFRESH_TOKEN_STORE = Symbol('REFRESH_TOKEN_STORE');
