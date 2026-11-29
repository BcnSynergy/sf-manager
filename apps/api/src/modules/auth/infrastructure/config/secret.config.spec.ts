import { MIN_SECRET_LENGTH, readSecret } from './secret.config';

// EN-180: a secret that is short, padded with whitespace or missing stops
// startup, and no error message ever echoes the secret's value.
describe('readSecret', () => {
  const originalEnv = process.env;
  const VALID = '0123456789abcdef'.repeat(2);

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('requires at least 32 characters', () => {
    expect(MIN_SECRET_LENGTH).toBe(32);
  });

  it('returns a secret of exactly the minimum length', () => {
    process.env.SOME_SECRET = VALID;

    expect(readSecret('SOME_SECRET')).toBe(VALID);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
  ])('throws when the secret is %s', (_case, value) => {
    if (value === undefined) {
      delete process.env.SOME_SECRET;
    } else {
      process.env.SOME_SECRET = value;
    }

    expect(() => readSecret('SOME_SECRET')).toThrow(
      new Error('SOME_SECRET environment variable is required'),
    );
  });

  it('throws when the secret is one character short, without echoing it or its length', () => {
    process.env.SOME_SECRET = VALID.slice(1);

    expect(() => readSecret('SOME_SECRET')).toThrow(
      new Error('SOME_SECRET must be at least 32 characters long'),
    );
  });

  // EN-182: length counts characters (code points), not UTF-16 code units.
  it('counts characters, not UTF-16 code units', () => {
    // 31 distinct emoji: 31 characters, 62 UTF-16 code units.
    process.env.SOME_SECRET = Array.from({ length: 31 }, (_, i) =>
      String.fromCodePoint(0x1f600 + i),
    ).join('');

    expect(() => readSecret('SOME_SECRET')).toThrow(
      new Error('SOME_SECRET must be at least 32 characters long'),
    );
  });

  it.each([
    [
      '32 distinct emoji (32 characters)',
      Array.from({ length: 32 }, (_, i) =>
        String.fromCodePoint(0x1f600 + i),
      ).join(''),
    ],
    ['one character that differs from the rest', `${'a'.repeat(63)}b`],
  ])('accepts %s', (_case, value) => {
    process.env.SOME_SECRET = value;

    expect(readSecret('SOME_SECRET')).toBe(value);
  });

  // EN-182: an obviously predictable secret stops startup.
  it.each([
    ['an ASCII', 'a'.repeat(64)],
    ['a non-ASCII', String.fromCodePoint(0x1f511).repeat(32)],
  ])(
    'throws when the secret is %s character repeated, without echoing it',
    (_case, value) => {
      process.env.SOME_SECRET = value;

      expect(() => readSecret('SOME_SECRET')).toThrow(
        new Error('SOME_SECRET must not be a single repeated character'),
      );
    },
  );

  it.each([
    ['leading', ` ${VALID}`],
    ['trailing', `${VALID}\n`],
  ])('throws on %s whitespace, without echoing the secret', (_case, value) => {
    process.env.SOME_SECRET = value;

    expect(() => readSecret('SOME_SECRET')).toThrow(
      new Error('SOME_SECRET must not start or end with whitespace'),
    );
  });
});
