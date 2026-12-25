import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/infrastructure/persistence/prisma.service';

// TD-62 (spec `privacy-notice`): GET /privacy-notice is public, so the login
// page can link to the notice, and PRIVACY_* is read when the app boots.
describe('GET /privacy-notice (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const originalEnv = process.env;

  async function boot(settings: Record<string, string>) {
    const inherited = Object.entries(originalEnv).filter(
      ([name]) => !name.startsWith('PRIVACY_'),
    );
    process.env = {
      ...Object.fromEntries(inherited),
      JWT_SECRET: 'e2e-test-jwt-secret-0123456789abcdef',
      THROTTLE_KEY_SECRET: 'test-throttle-key-secret-0123456789ab',
      CORS_ORIGIN: 'http://localhost:5173',
      ...settings,
    };
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) })
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    return app;
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
    process.env = originalEnv;
  });

  it('answers without a session only that the notice is off when nothing is set', async () => {
    const server = (await boot({})).getHttpServer();

    await request(server)
      .get('/privacy-notice')
      .expect(200)
      .expect({ enabled: false });
  });

  it('answers without a session the settings and the real session lifetimes', async () => {
    const server = (
      await boot({
        PRIVACY_NOTICE_DATE: '2026-12-25',
        PRIVACY_CONTROLLER_NAME: 'Example Org SL',
        PRIVACY_CONTROLLER_TAX_ID: 'B00000000',
        PRIVACY_CONTROLLER_ADDRESS: 'Example street 1, Barcelona',
        PRIVACY_CONTROLLER_EMAIL: 'privacy@example.com',
        PRIVACY_ACCOUNT_BASIS: 'contract',
        PRIVACY_REVIEW_BASIS: 'legal-obligation',
        PRIVACY_ACCOUNT_RETENTION_MONTHS: '12',
        PRIVACY_REVIEW_RETENTION_YEARS: '6',
        PRIVACY_BACKUP_RETENTION_DAYS: '14',
        PRIVACY_LOG_RETENTION_DAYS: '30',
        PRIVACY_HOSTING_PROVIDER: 'Example Hosting',
        PRIVACY_EMAIL_PROVIDER: 'Example Mail',
        PRIVACY_TRANSFERS: 'none',
        REFRESH_TOKEN_IDLE_TTL: '90m',
        REFRESH_TOKEN_ABSOLUTE_TTL: '2d',
      })
    ).getHttpServer();

    await request(server)
      .get('/privacy-notice')
      .expect(200)
      .expect({
        enabled: true,
        updatedOn: '2026-12-25',
        controller: {
          name: 'Example Org SL',
          taxId: 'B00000000',
          address: 'Example street 1, Barcelona',
          email: 'privacy@example.com',
          dpoEmail: null,
        },
        accountBasis: 'contract',
        reviewBasis: 'legal-obligation',
        retention: {
          accountMonths: 12,
          reviewYears: 6,
          backupDays: 14,
          logDays: 30,
        },
        providers: {
          hosting: 'Example Hosting',
          email: 'Example Mail',
          backup: null,
        },
        transfers: 'none',
        session: { idleMinutes: 90, maxMinutes: 2880 },
      });
  });

  it('refuses to boot on incomplete settings', async () => {
    await expect(
      boot({ PRIVACY_CONTROLLER_NAME: 'Example Org SL' }),
    ).rejects.toThrow('The privacy notice is incomplete, set: ');
  });
});
