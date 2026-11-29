import type { RefreshTokenPolicy } from '../../application/services/refresh-token-policy';
import { isProduction } from '../../../../shared/infrastructure/env/is-production';
import { readSecret } from './secret.config';

export const ACCESS_TOKEN_COOKIE_NAME = 'sf_access_token';
export const REFRESH_TOKEN_COOKIE_NAME = 'sf_refresh_token';
export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export interface AuthConfig {
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigin: string;
  cookie: {
    name: string;
    httpOnly: true;
    path: '/';
    secure: boolean;
    sameSite: 'lax' | 'strict';
    maxAge: number; // milliseconds, derived from jwtExpiresIn
  };
  // TD-5: refresh-token lifetimes, in milliseconds.
  refreshToken: RefreshTokenPolicy;
  // TD-5 S2: the refresh token's cookie. Its lifetime is the token's own
  // expiry, set per response. The path keeps it to the auth routes; it is
  // configurable because Caddy serves the API under /api in production.
  refreshCookie: {
    name: string;
    httpOnly: true;
    path: string;
    secure: boolean;
    sameSite: 'lax' | 'strict';
  };
}

const DURATION_UNIT_MS: Record<string, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

function parseDurationMs(value: string, variable: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(value);
  if (!match) {
    throw new Error(
      `Invalid ${variable} format: "${value}" (expected e.g. "2h", "30m")`,
    );
  }
  const [, amount, unit] = match;
  return Number(amount) * DURATION_UNIT_MS[unit];
}

// design.md: typed factory reading plain process.env (no @nestjs/config —
// consistent with main.ts's existing dotenv/config import). Throws at
// call-time if JWT_SECRET or CORS_ORIGIN is missing — an unset CORS_ORIGIN
// must fail fast rather than silently falling through to the `cors`
// package's default "allow any origin" behavior for a missing `origin`
// option, which would recreate the wildcard-plus-credentials
// misconfiguration Architecture Decision 5 exists to prevent.
//
// Only actually invoked when AuthModule is instantiated by Nest's DI
// container — this PR wires the call site (auth.module.ts's
// JwtModule.registerAsync() and the AUTH_CONFIG provider), but AuthModule
// itself is not imported into AppModule until PR 4 (app.module.ts/main.ts
// wiring), and no PR 3 test builds AuthModule through Nest's container.
export function getAuthConfig(): AuthConfig {
  // EN-180: missing, short or whitespace-padded secrets stop startup.
  const jwtSecret = readSecret('JWT_SECRET');

  const corsOrigin = process.env.CORS_ORIGIN;
  if (!corsOrigin) {
    throw new Error('CORS_ORIGIN environment variable is required');
  }
  assertIsOrigin(corsOrigin);

  const jwtExpiresIn = process.env.JWT_EXPIRES_IN ?? '15m';
  const maxAge = parseDurationMs(jwtExpiresIn, 'JWT_EXPIRES_IN');
  const production = isProduction(process.env.NODE_ENV);

  return {
    jwtSecret,
    jwtExpiresIn,
    corsOrigin,
    cookie: {
      name: ACCESS_TOKEN_COOKIE_NAME,
      httpOnly: true,
      path: '/',
      secure: production,
      sameSite: production ? 'strict' : 'lax',
      maxAge,
    },
    refreshCookie: {
      name: REFRESH_TOKEN_COOKIE_NAME,
      httpOnly: true,
      path: refreshCookiePath(),
      secure: production,
      sameSite: production ? 'strict' : 'lax',
    },
    // TD-5 S5 defaults: "8 h inactiv. / 7 d máx."; S4 grace window 10s.
    refreshToken: {
      idleTtlMs: positiveDurationFromEnv('REFRESH_TOKEN_IDLE_TTL', '8h'),
      absoluteTtlMs: positiveDurationFromEnv(
        'REFRESH_TOKEN_ABSOLUTE_TTL',
        '7d',
      ),
      // Zero is allowed: strict rotation with no grace exchange.
      reuseGraceMs: durationFromEnv('REFRESH_TOKEN_REUSE_GRACE', '10s'),
    },
  };
}

// EN-140: browsers send `Origin` as a serialized origin (lower-case
// scheme://host[:port], no path), and SameOriginGuard and enableCors compare
// CORS_ORIGIN with it exactly. Any other shape, such as a trailing slash,
// would refuse every refresh and logout with 403, so it fails fast at boot.
function assertIsOrigin(value: string): void {
  let origin: string | undefined;
  try {
    origin = new URL(value).origin;
  } catch {
    origin = undefined;
  }
  if (origin === value) {
    return;
  }
  const message = `CORS_ORIGIN must be an origin (scheme://host[:port]), got "${value}"`;
  throw new Error(
    origin && origin !== 'null'
      ? `${message}; did you mean "${origin}"?`
      : message,
  );
}

function refreshCookiePath(): string {
  const path = process.env.REFRESH_TOKEN_COOKIE_PATH ?? '/auth';
  if (!path.startsWith('/')) {
    throw new Error(
      `REFRESH_TOKEN_COOKIE_PATH must start with "/", got "${path}"`,
    );
  }
  return path;
}

// A duration env variable in JWT_EXPIRES_IN's format, or its fallback.
function durationFromEnv(variable: string, fallback: string): number {
  return parseDurationMs(process.env[variable] ?? fallback, variable);
}

// A zero lifetime would reject every refresh, so it fails fast at boot.
function positiveDurationFromEnv(variable: string, fallback: string): number {
  const ms = durationFromEnv(variable, fallback);
  if (ms === 0) {
    throw new Error(`${variable} must be greater than zero`);
  }
  return ms;
}
