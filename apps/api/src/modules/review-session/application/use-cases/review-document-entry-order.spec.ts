import { ElementReviewEntry } from '../../domain/element-review-entry.entity';
import { QuestionAnswer } from '../../domain/question-answer.entity';
import { compareDocumentEntries } from './review-document-entry-order';

// spec.md "Entries and answers are returned in a deterministic order":
// element code ascending, code-less entries last, ties (including among
// code-less entries) broken by recordedAt then entry id. The code is the one
// frozen on the entry when its session was completed (label-snapshot).
describe('compareDocumentEntries', () => {
  function buildEntry(
    id: string,
    code: string | null,
    recordedAt = new Date('2026-01-02T00:00:00.000Z'),
  ): ElementReviewEntry {
    return ElementReviewEntry.reviewed({
      id,
      reviewSessionId: 'session-1',
      inspectableElementId: `element-of-${id}`,
      answers: [
        new QuestionAnswer({
          id: `answer-${id}`,
          elementReviewEntryId: id,
          questionId: 'question-1',
          answer: 'YES',
        }),
      ],
      recordedAt,
      frozenLabels: { code, name: null, location: null },
    });
  }

  const orderIds = (entries: ElementReviewEntry[]): string[] =>
    [...entries].sort(compareDocumentEntries).map((entry) => entry.id);

  it('orders entries by element code ascending', () => {
    expect(
      orderIds([
        buildEntry('entry-z', 'EXT-002'),
        buildEntry('entry-a', 'EXT-001'),
      ]),
    ).toEqual(['entry-a', 'entry-z']);
  });

  it('sorts code-less entries (no frozen code) after every coded entry', () => {
    expect(
      orderIds([
        buildEntry('entry-codeless', null),
        buildEntry('entry-coded', 'EXT-001'),
      ]),
    ).toEqual(['entry-coded', 'entry-codeless']);
  });

  it('breaks a same-code tie by recordedAt ascending', () => {
    expect(
      orderIds([
        buildEntry(
          'entry-later',
          'EXT-001',
          new Date('2026-01-02T00:02:00.000Z'),
        ),
        buildEntry(
          'entry-earlier',
          'EXT-001',
          new Date('2026-01-02T00:01:00.000Z'),
        ),
      ]),
    ).toEqual(['entry-earlier', 'entry-later']);
  });

  it('breaks a same-code, same-recordedAt tie by entry id ascending', () => {
    const recordedAt = new Date('2026-01-02T00:00:00.000Z');
    expect(
      orderIds([
        buildEntry('entry-b', 'EXT-001', recordedAt),
        buildEntry('entry-a', 'EXT-001', recordedAt),
      ]),
    ).toEqual(['entry-a', 'entry-b']);
  });

  it('breaks a tie among code-less entries by recordedAt then id', () => {
    const recordedAt = new Date('2026-01-02T00:00:00.000Z');
    expect(
      orderIds([
        buildEntry('entry-later', null, new Date('2026-01-02T00:05:00.000Z')),
        buildEntry('entry-earlier-b', null, recordedAt),
        buildEntry('entry-earlier-a', null, recordedAt),
      ]),
    ).toEqual(['entry-earlier-a', 'entry-earlier-b', 'entry-later']);
  });
});
