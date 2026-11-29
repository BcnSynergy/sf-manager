// password-reset S4 (ADR-013): persistence for emailed reset links. One
// record per link; only the SHA-256 of the opaque token is ever stored.
export interface NewPasswordResetToken {
  id: string;
  userId: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
}

export interface CompleteResetInput {
  tokenHash: string;
  passwordHash: string;
  now: Date;
}

export interface PasswordResetTokenStore {
  // In one transaction: marks the user's earlier unused tokens as used (a new
  // request invalidates them), then stores the new token.
  createReplacingUnused(token: NewPasswordResetToken): Promise<void>;

  // EN-196: completes a reset as one all-or-nothing step. Consumes the token
  // only if it exists, is unused and has not expired at `now`, then replaces
  // its (active) user's password hash with `passwordHash` and revokes every
  // refresh token of that user at `now`, and returns the user. Returns null
  // when the token cannot be consumed (unknown, used or expired, all alike)
  // or its user is soft-deleted; the hash and the sessions are then left
  // unchanged. Two concurrent calls cannot both win, and a failure in any
  // step leaves the token usable and nothing changed.
  completeReset(input: CompleteResetInput): Promise<{ userId: string } | null>;

  // Opportunistic cleanup of the tokens past their expiry.
  deleteExpired(now: Date): Promise<void>;
}

export const PASSWORD_RESET_TOKEN_STORE = Symbol('PASSWORD_RESET_TOKEN_STORE');
