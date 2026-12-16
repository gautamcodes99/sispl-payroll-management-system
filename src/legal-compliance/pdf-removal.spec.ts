import { remainingState, validateRemoval } from './pdf-removal.service';
type File = Parameters<typeof validateRemoval>[0];
const request = { version: 1, confirmed: true, archiveId: 21 };
const archive = {
  id: 21,
  evidence: { action: 'PDF_ARCHIVED' },
  reviewedById: 7,
  reviewedAt: new Date(),
};
const sample = (archived = false) =>
  ({
    version: 1,
    state: 'REVIEW_REQUIRED',
    replacesId: null,
    document: { state: 'REVIEW_REQUIRED' },
    reviews: archived ? [archive] : [],
    _count: { payments: 0, revisions: 0 },
  }) as unknown as File;
describe('PDF removal safeguards', () => {
  it('returns to pending when empty', () =>
    expect(remainingState([])).toBe('PENDING'));
  it('retains unresolved files', () =>
    expect(
      remainingState([{ state: 'REVIEW_REQUIRED' }, { state: 'COMPLETED' }]),
    ).toBe('REVIEW_REQUIRED'));
  it('retains completed evidence', () =>
    expect(remainingState([{ state: 'COMPLETED' }])).toBe('COMPLETED'));
  it('retains accepted exceptions', () =>
    expect(remainingState([{ state: 'COMPLETED_WITH_REMARKS' }])).toBe(
      'COMPLETED_WITH_REMARKS',
    ));
  it('allows an eligible current file', () =>
    expect(() =>
      validateRemoval(sample(), 'archive', request, false),
    ).not.toThrow());
  it('allows recovery', () =>
    expect(() =>
      validateRemoval(sample(true), 'restore', request, false),
    ).not.toThrow());
  it('requires soft deletion first', () =>
    expect(() => validateRemoval(sample(), 'purge', request, false)).toThrow());
  it('rejects stale bin entries', () =>
    expect(() =>
      validateRemoval(
        sample(true),
        'purge',
        { ...request, archiveId: 22 },
        false,
      ),
    ).toThrow());
  it('blocks repeat removal', () =>
    expect(() =>
      validateRemoval(sample(true), 'archive', request, false),
    ).toThrow());
  it('protects paid receipts', () => {
    const f = sample();
    f._count.payments = 1;
    expect(() => validateRemoval(f, 'archive', request, false)).toThrow();
  });
  it('protects supporting files and comparisons', () =>
    expect(() =>
      validateRemoval(sample(), 'archive', request, true),
    ).toThrow());
  it('protects replaced files', () => {
    const f = sample();
    f._count.revisions = 1;
    expect(() => validateRemoval(f, 'archive', request, false)).toThrow();
  });
  it('keeps revision ancestry', () => {
    const f = sample(true);
    f.replacesId = 12;
    expect(() => validateRemoval(f, 'purge', request, false)).toThrow();
  });
  it('rejects restore during interrupted purge', () => {
    const f = sample(true);
    f.reviews.push({ ...archive, evidence: { action: 'PDF_PURGE_REQUESTED' } });
    expect(() => validateRemoval(f, 'restore', request, false)).toThrow();
  });
  it('checks version', () =>
    expect(() =>
      validateRemoval(sample(), 'archive', { ...request, version: 2 }, false),
    ).toThrow());
  it('protects closed documents', () => {
    const f = sample();
    f.document.state = 'COMPLETED';
    expect(() => validateRemoval(f, 'archive', request, false)).toThrow();
  });
});
