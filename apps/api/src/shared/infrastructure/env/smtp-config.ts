import { isProduction } from './is-production';
import { parsePositiveInteger } from './positive-integer';

// password-reset S2 (ADR-018): outgoing email goes through any SMTP relay
// (Lettermint in production). Production must set every value, so a stack that
// cannot send email fails to start instead of failing on the first reset
// request. Outside production an unset SMTP_HOST means the local catcher
// from docker-compose.yml (Mailpit), with no credentials. Messages never
// include the password.
export interface SmtpConfig {
  host: string;
  port: number;
  // Implicit TLS (port 465); otherwise the connection upgrades with STARTTLS.
  secure: boolean;
  // Credentials are never sent over a connection that did not upgrade to
  // TLS; production requires it even without credentials.
  requireTLS: boolean;
  auth: { user: string; pass: string } | null;
  from: string;
}

const DEV_DEFAULT: SmtpConfig = {
  host: 'localhost',
  port: 1025,
  secure: false,
  requireTLS: false,
  auth: null,
  from: 'SF-Manager <no-reply@sf-manager.local>',
};

const MAX_PORT = 65535;
// Mail submission with STARTTLS, the production default.
const SUBMISSION_PORT = 587;
// The one port that speaks TLS from the first byte.
const IMPLICIT_TLS_PORT = 465;

// The two sender forms the docs describe: `address` and `Name <address>`, the
// name optionally in double quotes. Stricter than nodemailer on purpose
// (EN-317): nodemailer 11 refuses a value with its surrounding quotes kept,
// and every version takes the quotes of `'no-reply@example.com'` as part of
// the address.
// No invisible characters (\p{Cf}): a pasted zero-width space would stay in
// the address.
const ATOM = String.raw`[^\s<>@"(),:;\\[\].\p{Cc}\p{Cf}]+`;
const LABEL = String.raw`[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?`;
const ADDRESS = String.raw`(?!')${ATOM}(?:\.${ATOM})*@${LABEL}(?:\.${LABEL})*`;
const QUOTED_NAME = String.raw`"[^"\\\p{Cc}]*"`;
// Parentheses must be closed: they are comments in an email header.
const PLAIN_NAME = String.raw`(?:[^<>@"()\\\p{Cc}]|\([^<>@"()\\\p{Cc}]*\))*`;
const SENDER = new RegExp(
  `^(?:${ADDRESS}|(?:${QUOTED_NAME}\\s*|${PLAIN_NAME})<${ADDRESS}>)$`,
  'u',
);

// Unset, empty and whitespace-only all count as missing, so `SMTP_HOST=" "`
// stops production at start instead of failing every send.
function present(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === '' ? undefined : value;
}

export function getSmtpConfig(env: NodeJS.ProcessEnv): SmtpConfig {
  const production = isProduction(env.NODE_ENV);
  const host = present(env.SMTP_HOST);
  if (host === undefined) {
    if (production) {
      throw new Error('SMTP_HOST must be set in production');
    }
    // The other SMTP values describe a relay; without one they are ignored.
    return { ...DEV_DEFAULT };
  }

  if (production) {
    for (const name of ['SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM']) {
      if (present(env[name]) === undefined) {
        throw new Error(`${name} must be set in production`);
      }
    }
  }

  const port = parsePositiveInteger(
    'SMTP_PORT',
    env.SMTP_PORT,
    production ? SUBMISSION_PORT : DEV_DEFAULT.port,
    MAX_PORT,
  );
  const user = present(env.SMTP_USER);
  const pass = present(env.SMTP_PASSWORD);
  if ((user === undefined) !== (pass === undefined)) {
    throw new Error('SMTP_USER and SMTP_PASSWORD must be set together');
  }
  if (pass !== undefined && pass !== pass.trim()) {
    throw new Error('SMTP_PASSWORD must not start or end with whitespace');
  }
  const from = present(env.SMTP_FROM) ?? DEV_DEFAULT.from;
  if (!SENDER.test(from.trim())) {
    throw new Error(
      'SMTP_FROM must be an email address or Name <address>, with no quotes around the whole value',
    );
  }

  const secure = port === IMPLICIT_TLS_PORT;
  const auth = user !== undefined && pass !== undefined ? { user, pass } : null;
  return {
    host,
    port,
    secure,
    // Credentials never cross a connection that did not upgrade to TLS, in
    // production or not; only the credential-less local catcher skips it.
    requireTLS: !secure && (production || auth !== null),
    auth,
    from,
  };
}
