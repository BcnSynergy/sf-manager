import { BadRequestException, HttpException } from '@nestjs/common';
import { createUserSchema, updateUserSchema } from '@sf-manager/validation';
import { z } from 'zod';
import { UserCodedZodValidationPipe } from './user-coded-zod-validation.pipe';

// maintenance-company design.md Decision 5 / openspec/changes/maintenance-company/
// tasks.md 13.1, renamed per review-history-manager-capability/design.md
// Decision 6: Nest resolves a @Body() pipe during parameter binding,
// before UsersController's method body (and its try/catch, and
// mapMaintenanceCompanyError) ever runs — a plain ZodValidationPipe
// rejection for these tagged shapes therefore never carries a `code`. This
// pipe recognizes the schema's own `params.userErrorCode` tag (not by
// string-matching `message`) and attaches the matching UserErrorCode
// before throwing. A local minimal schema is used here (rather than
// importing createUserSchema) so this spec exercises the pipe's own
// tag-detection logic in isolation, for both the maintenance-company and
// manager-capability tag producers.
describe('UserCodedZodValidationPipe', () => {
  const schema = z
    .object({
      email: z.string().min(1),
      taggedCode: z
        .enum(['REQUIRED', 'NOT_ALLOWED', 'CAPABILITY_NOT_ALLOWED'])
        .optional(),
    })
    .superRefine((data, ctx) => {
      if (data.taggedCode === 'REQUIRED') {
        ctx.addIssue({
          code: 'custom',
          path: ['maintenanceCompanyId'],
          message: 'Role "X" requires a maintenanceCompanyId',
          params: { userErrorCode: 'MAINTENANCE_COMPANY_REQUIRED' },
        });
      }
      if (data.taggedCode === 'NOT_ALLOWED') {
        ctx.addIssue({
          code: 'custom',
          path: ['maintenanceCompanyId'],
          message: 'Role "X" does not accept a maintenanceCompanyId',
          params: {
            userErrorCode: 'MAINTENANCE_COMPANY_NOT_ALLOWED',
          },
        });
      }
      if (data.taggedCode === 'CAPABILITY_NOT_ALLOWED') {
        ctx.addIssue({
          code: 'custom',
          path: ['managerCapabilities'],
          message: 'Role "X" does not accept managerCapabilities',
          params: {
            userErrorCode: 'MANAGER_CAPABILITIES_NOT_ALLOWED',
          },
        });
      }
    });

  it('throws a coded exception with code MAINTENANCE_COMPANY_REQUIRED when the schema tags a REQUIRED issue', () => {
    const pipe = new UserCodedZodValidationPipe(schema);

    let thrown: unknown;
    try {
      pipe.transform({ email: 'a@example.com', taggedCode: 'REQUIRED' });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(HttpException);
    expect((thrown as HttpException).getResponse()).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      code: 'MAINTENANCE_COMPANY_REQUIRED',
      message: 'Role "X" requires a maintenanceCompanyId',
    });
  });

  it('throws a coded exception with code MAINTENANCE_COMPANY_NOT_ALLOWED when the schema tags a NOT_ALLOWED issue', () => {
    const pipe = new UserCodedZodValidationPipe(schema);

    let thrown: unknown;
    try {
      pipe.transform({ email: 'a@example.com', taggedCode: 'NOT_ALLOWED' });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(HttpException);
    expect((thrown as HttpException).getResponse()).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      code: 'MAINTENANCE_COMPANY_NOT_ALLOWED',
      message: 'Role "X" does not accept a maintenanceCompanyId',
    });
  });

  it('throws a coded exception with code MANAGER_CAPABILITIES_NOT_ALLOWED when the schema tags a capability issue (design.md Decision 6 — second consumer)', () => {
    const pipe = new UserCodedZodValidationPipe(schema);

    let thrown: unknown;
    try {
      pipe.transform({
        email: 'a@example.com',
        taggedCode: 'CAPABILITY_NOT_ALLOWED',
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(HttpException);
    expect((thrown as HttpException).getResponse()).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      code: 'MANAGER_CAPABILITIES_NOT_ALLOWED',
      message: 'Role "X" does not accept managerCapabilities',
    });
  });

  it('falls through to the generic BadRequestException for a schema failure unrelated to any tagged field', () => {
    const pipe = new UserCodedZodValidationPipe(schema);

    expect(() => pipe.transform({ email: '' })).toThrow(BadRequestException);
    try {
      pipe.transform({ email: '' });
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      const response = (error as BadRequestException).getResponse();
      expect(response).not.toHaveProperty('code');
    }
  });

  // TD-72: packages/validation tags its issues with plain strings, so a tag
  // that is not a code of the API contract must never reach a client.
  it.each(['NOT_A_CONTRACT_CODE', 'toString'])(
    'ignores the unknown tag %s and answers with the generic BadRequestException',
    (userErrorCode) => {
      const pipe = new UserCodedZodValidationPipe(
        z.string().superRefine((_value, ctx) => {
          ctx.addIssue({
            code: 'custom',
            message: 'Unknown tag',
            params: { userErrorCode },
          });
        }),
      );

      let thrown: unknown;
      try {
        pipe.transform('any');
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(BadRequestException);
      expect((thrown as BadRequestException).getResponse()).not.toHaveProperty(
        'code',
      );
    },
  );

  it('uses a known tag that comes after an unknown one', () => {
    const pipe = new UserCodedZodValidationPipe(
      z.string().superRefine((_value, ctx) => {
        for (const userErrorCode of [
          'NOT_A_CONTRACT_CODE',
          'MAINTENANCE_COMPANY_REQUIRED',
        ]) {
          ctx.addIssue({
            code: 'custom',
            message: userErrorCode,
            params: { userErrorCode },
          });
        }
      }),
    );

    let thrown: unknown;
    try {
      pipe.transform('any');
    } catch (error) {
      thrown = error;
    }

    expect((thrown as HttpException).getResponse()).toMatchObject({
      code: 'MAINTENANCE_COMPANY_REQUIRED',
    });
  });

  // The tests above use a local schema. This one fails if a real schema renames
  // or drops one of these tags. It does not notice a new tag.
  it.each([
    [
      'MAINTENANCE_COMPANY_REQUIRED',
      createUserSchema,
      { role: 'MAINTENANCE_TECHNICIAN' },
    ],
    [
      'MAINTENANCE_COMPANY_NOT_ALLOWED',
      createUserSchema,
      {
        role: 'MANAGER',
        maintenanceCompanyId: '018f2c9e-6b2b-7c3e-8b0a-1234567890ab',
      },
    ],
    [
      'MANAGER_CAPABILITIES_NOT_ALLOWED',
      updateUserSchema,
      { role: 'SYSTEM_ADMIN', managerCapabilities: ['VIEW_ALL_REVIEWS'] },
    ],
  ])('recognizes the %s tag of the real schema', (code, realSchema, fields) => {
    const pipe = new UserCodedZodValidationPipe(realSchema);

    let thrown: unknown;
    try {
      pipe.transform({
        email: 'a@example.com',
        fullName: 'Test User',
        password: 'Probe-only-value-123',
        ...fields,
      });
    } catch (error) {
      thrown = error;
    }

    expect((thrown as HttpException).getResponse()).toMatchObject({ code });
  });

  it('passes a valid payload through unchanged', () => {
    const pipe = new UserCodedZodValidationPipe(schema);

    expect(pipe.transform({ email: 'a@example.com' })).toEqual({
      email: 'a@example.com',
    });
  });
});
