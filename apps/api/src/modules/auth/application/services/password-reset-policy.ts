// password-reset S4: how long an emailed link lives, where it points, and
// how long shutdown waits for the requests still running.
// Built from AuthConfig by AuthModule, so the application layer does not
// depend on the infrastructure config.
export interface PasswordResetPolicy {
  tokenTtlMs: number;
  // The web app's origin (scheme://host[:port]); the link is
  // `<webOrigin>/reset-password#token=<token>`.
  webOrigin: string;
  // How long shutdown waits for requests already answered 202 (EN-197); a
  // hung relay must not block it forever.
  drainTimeoutMs: number;
}

export const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60_000;
// Below Docker's default 10 s stop grace (`docker stop`, Compose), so the
// warning is logged and the rest of shutdown runs before SIGKILL.
export const PASSWORD_RESET_DRAIN_TIMEOUT_MS = 8_000;

export const PASSWORD_RESET_POLICY = Symbol('PASSWORD_RESET_POLICY');
