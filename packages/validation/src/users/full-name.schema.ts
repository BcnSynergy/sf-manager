import { z } from 'zod';

// signer-name S2: the user's required full name — trimmed, non-empty, at most
// 100 characters. One source of truth for createUserSchema, updateUserSchema
// and the web forms (ADR-015).
export const FULL_NAME_MAX_LENGTH = 100;

export const fullNameSchema = z.string().trim().min(1).max(FULL_NAME_MAX_LENGTH);
