import { ReviewSession } from '../../domain/review-session.entity';
import { ReviewSessionMapper } from './review-session.mapper';

// ADR-013: dedicated mapper between Prisma's row-shaped query result and the
// hand-written domain entity — mirrors CommunityMapper.spec.ts.
//
// review-history-company-scope/design.md Decision 1: performedByCompanyId
// must round-trip in BOTH directions — the snapshot is meaningless if the
// mapper drops it on read or forgets it on write.
describe('ReviewSessionMapper', () => {
  const baseRecord = {
    id: '01930000-0000-7000-8000-000000000701',
    communityId: '01930000-0000-7000-8000-000000000101',
    templateId: '01930000-0000-7000-8000-000000000501',
    performedById: '01930000-0000-7000-8000-000000000001',
    status: 'draft' as const,
    startedAt: new Date('2026-01-01T00:00:00.000Z'),
    completedAt: null,
    performedByCompanyId: null as string | null,
    signatureStorageKey: null as string | null,
    performerName: null as string | null,
    letterheadName: null as string | null,
    letterheadLegalName: null as string | null,
    letterheadTaxId: null as string | null,
    letterheadAddress: null as string | null,
    letterheadPhone: null as string | null,
    letterheadEmail: null as string | null,
    letterheadLogoKey: null as string | null,
    communityName: null as string | null,
    maintenanceCompanyName: null as string | null,
    performerEmail: null as string | null,
  };

  describe('toDomain', () => {
    it('maps a record whose performer had a company at creation', () => {
      const session = ReviewSessionMapper.toDomain({
        ...baseRecord,
        performedByCompanyId: '01930000-0000-7000-8000-000000000901',
      });

      expect(session.performedByCompanyId).toBe(
        '01930000-0000-7000-8000-000000000901',
      );
    });

    it('maps a record whose performer had no company at creation', () => {
      const session = ReviewSessionMapper.toDomain({
        ...baseRecord,
        performedByCompanyId: null,
      });

      expect(session.performedByCompanyId).toBeNull();
    });
  });

  describe('frozen labels', () => {
    it('maps the session and entry label columns on read', () => {
      const session = ReviewSessionMapper.toDomain(
        {
          ...baseRecord,
          letterheadName: 'ACME',
          letterheadLegalName: 'ACME S.L.',
          letterheadTaxId: 'B1',
          letterheadAddress: 'Street 1',
          letterheadPhone: '+34 1',
          letterheadEmail: 'a@acme.example',
          letterheadLogoKey: 'logos/l.png',
          communityName: 'Sunset',
          maintenanceCompanyName: 'Fire Co',
          performerEmail: 'p@example.com',
        },
        [
          {
            id: 'entry-1',
            reviewSessionId: baseRecord.id,
            inspectableElementId: 'element-1',
            observations: 'Inaccessible',
            recordedAt: new Date('2026-01-02T00:00:00.000Z'),
            elementCode: 'EXT-001',
            elementName: 'Extinguisher',
            elementLocation: 'Ground floor',
            answers: [],
          },
          {
            id: 'entry-2',
            reviewSessionId: baseRecord.id,
            inspectableElementId: 'element-2',
            observations: null,
            recordedAt: new Date('2026-01-02T00:00:00.000Z'),
            elementCode: 'EXT-002',
            elementName: 'Other',
            elementLocation: 'Roof',
            answers: [
              {
                id: 'answer-1',
                elementReviewEntryId: 'entry-2',
                questionId: 'question-1',
                answer: 'YES',
              },
            ],
          },
        ],
      );

      expect(session.frozenLabels).toEqual({
        letterheadName: 'ACME',
        letterheadLegalName: 'ACME S.L.',
        letterheadTaxId: 'B1',
        letterheadAddress: 'Street 1',
        letterheadPhone: '+34 1',
        letterheadEmail: 'a@acme.example',
        letterheadLogoKey: 'logos/l.png',
        communityName: 'Sunset',
        maintenanceCompanyName: 'Fire Co',
        performerEmail: 'p@example.com',
      });
      expect(session.entries.map((entry) => entry.frozenLabels)).toEqual([
        { code: 'EXT-001', name: 'Extinguisher', location: 'Ground floor' },
        { code: 'EXT-002', name: 'Other', location: 'Roof' },
      ]);
    });

    it('maps NULL columns to NULL labels', () => {
      const session = ReviewSessionMapper.toDomain(baseRecord);

      expect(Object.values(session.frozenLabels)).toEqual(Array(10).fill(null));
    });
  });

  describe('signatureStorageKey', () => {
    it('maps the recorded signature copy key on read', () => {
      const session = ReviewSessionMapper.toDomain({
        ...baseRecord,
        signatureStorageKey: 'review-signatures/s-1.png',
      });

      expect(session.signatureStorageKey).toBe('review-signatures/s-1.png');
    });

    it('maps a session signed before the signature existed to null', () => {
      const session = ReviewSessionMapper.toDomain(baseRecord);

      expect(session.signatureStorageKey).toBeNull();
    });
  });

  describe('performerName', () => {
    it('maps the frozen performer name on read', () => {
      const session = ReviewSessionMapper.toDomain({
        ...baseRecord,
        performerName: 'Ana Garcia',
      });

      expect(session.performerName).toBe('Ana Garcia');
    });

    it('maps a session without a frozen name to null', () => {
      const session = ReviewSessionMapper.toDomain(baseRecord);

      expect(session.performerName).toBeNull();
    });
  });

  describe('toPersistence', () => {
    it('includes the attributed company id in the create payload', () => {
      const session = new ReviewSession({
        id: baseRecord.id,
        communityId: baseRecord.communityId,
        templateId: baseRecord.templateId,
        performedById: baseRecord.performedById,
        status: 'draft',
        startedAt: baseRecord.startedAt,
        completedAt: null,
        performedByCompanyId: '01930000-0000-7000-8000-000000000901',
      });

      const data = ReviewSessionMapper.toPersistence(session);

      expect(data.performedByCompanyId).toBe(
        '01930000-0000-7000-8000-000000000901',
      );
    });

    it('includes a null attribution when the performer had no company', () => {
      const session = new ReviewSession({
        id: baseRecord.id,
        communityId: baseRecord.communityId,
        templateId: baseRecord.templateId,
        performedById: baseRecord.performedById,
        status: 'draft',
        startedAt: baseRecord.startedAt,
        completedAt: null,
        performedByCompanyId: null,
      });

      const data = ReviewSessionMapper.toPersistence(session);

      expect(data.performedByCompanyId).toBeNull();
    });
  });
});
