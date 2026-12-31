// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const prismaImport = {
  name: '@prisma/client',
  message:
    'ADR-013: @prisma/client may only be imported inside infrastructure/persistence/** repository implementations, never in domain/application/presentation layers.',
};

// The API contract is the HTTP format, so only presentation may know it.
const apiContractsImport = {
  name: '@sf-manager/api-contracts',
  message:
    'Only presentation may import the HTTP contract. In other layers, throw a domain or application error and let the controller translate it.',
};

// ADR-019: packages/validation is a shared kernel plus the request schemas.
// domain and application may use the kernel only. Add a name here only if it
// meets the ADR's rule: a business concept or rule that the web needs too, or
// that a schema in the package must match. Never a request schema or its type.
const validationKernelImport = {
  name: '@sf-manager/validation',
  allowImportNames: [
    'AnswerValue',
    'ELEMENT_CODE_ALPHABET',
    'ELEMENT_CODE_LENGTH',
    'ElementType',
    'PasswordResetLocale',
    'ReviewFrequency',
    'ReviewSessionStatus',
    'ReviewTemplateStatus',
    'isMaintenanceRole',
    'passwordSchema',
  ],
  message:
    'ADR-019: domain and application may import only the shared kernel of this package, not its request schemas.',
};

// `paths` matches a package name exactly, so longer paths need a pattern.
const packageSubpaths = {
  group: ['@sf-manager/validation/*', '@sf-manager/api-contracts/*'],
  message: 'Import the package by its name, not a file inside it.',
};

export default tseslint.config(
  {
    ignores: ['eslint.config.mjs'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      'prettier/prettier': ['error', { endOfLine: 'auto' }],
    },
  },
  // ADR-013: Prisma is an infrastructure-layer concern only. PrismaClient (and
  // its generated types) must never leak into domain/application/presentation
  // code — only into infrastructure/persistence/** repository implementations.
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [prismaImport, apiContractsImport],
        },
      ],
    },
  },
  {
    files: ['src/**/infrastructure/persistence/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: [apiContractsImport] }],
    },
  },
  {
    files: ['src/**/domain/**/*.ts', 'src/**/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [prismaImport, apiContractsImport, validationKernelImport],
          patterns: [packageSubpaths],
        },
      ],
    },
  },
  {
    files: ['src/**/presentation/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: [prismaImport] }],
    },
  },
  // Jest mock objects (`{ method: jest.fn() }`) typed against a port
  // interface trigger this rule as a false positive whenever a test passes
  // `expect(mock.method)` — the property access is flagged as an "unbound
  // method" even though it's a plain jest.fn(), not a real class method
  // that depends on `this`. Standard practice for typescript-eslint + jest.
  {
    files: ['src/**/*.spec.ts'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
    },
  },
);
