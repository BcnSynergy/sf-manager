import { describe, expect, it } from 'vitest';
import { createUserSchema } from './create-user.schema';
import { updateUserSchema } from './update-user.schema';

const validCreate = {
  email: 'a@example.com',
  password: 'abcdefghi1',
  role: 'SYSTEM_ADMIN',
  fullName: 'Ada Lovelace',
};

// signer-name S2: a required, trimmed, non-empty full name of at most 100
// characters on create; optional (same rule when present) on update.
describe('createUserSchema — fullName', () => {
  it('accepts a valid full name and trims it', () => {
    const result = createUserSchema.safeParse({
      ...validCreate,
      fullName: '  Ada Lovelace  ',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.fullName).toBe('Ada Lovelace');
    }
  });

  it('rejects a missing full name', () => {
    const withoutName: Record<string, unknown> = { ...validCreate };
    delete withoutName.fullName;
    expect(createUserSchema.safeParse(withoutName).success).toBe(false);
  });

  it('rejects an empty and a whitespace-only full name', () => {
    expect(createUserSchema.safeParse({ ...validCreate, fullName: '' }).success).toBe(false);
    expect(createUserSchema.safeParse({ ...validCreate, fullName: '   ' }).success).toBe(false);
  });

  it('accepts exactly 100 characters and rejects 101', () => {
    expect(createUserSchema.safeParse({ ...validCreate, fullName: 'a'.repeat(100) }).success).toBe(
      true,
    );
    expect(createUserSchema.safeParse({ ...validCreate, fullName: 'a'.repeat(101) }).success).toBe(
      false,
    );
  });
});

describe('updateUserSchema — fullName', () => {
  it('accepts a payload with only a full name and trims it', () => {
    const result = updateUserSchema.safeParse({ fullName: ' Grace Hopper ' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.fullName).toBe('Grace Hopper');
    }
  });

  it('accepts a payload without a full name', () => {
    expect(updateUserSchema.safeParse({ email: 'a@example.com' }).success).toBe(true);
  });

  it('rejects an empty, whitespace-only and over-long full name', () => {
    expect(updateUserSchema.safeParse({ fullName: '' }).success).toBe(false);
    expect(updateUserSchema.safeParse({ fullName: '  ' }).success).toBe(false);
    expect(updateUserSchema.safeParse({ fullName: 'a'.repeat(101) }).success).toBe(false);
  });
});
