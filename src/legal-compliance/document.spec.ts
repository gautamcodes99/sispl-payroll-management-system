import { DocumentStorage, inspectPdf, pdfContent } from './document.storage';
import { validateScope } from './document.service';
import type { UploadItemDto } from './document.dto';
describe('Compliance PDF intake', () => {
  const file = {
    originalname: 'receipt.pdf',
    mimetype: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7\nsample\n%%EOF\n'),
  };
  const item: UploadItemDto = {
    month: '2026-12',
    type: 'EPF_ECR',
    kind: 'ORIGINAL',
    siteId: 1,
    token: 'test',
  };
  it('identifies identical content across names', () =>
    expect(inspectPdf({ ...file, originalname: 'different.pdf' }).sha256).toBe(
      inspectPdf(file).sha256,
    ));
  it('rejects paths', () =>
    expect(() =>
      inspectPdf({ ...file, originalname: '../sample.pdf' }),
    ).toThrow());
  it('rejects other formats', () =>
    expect(() => inspectPdf({ ...file, mimetype: 'text/plain' })).toThrow());
  it('rejects incorrect headers', () =>
    expect(() =>
      inspectPdf({ ...file, buffer: Buffer.from('abc') }),
    ).toThrow());
  it('rejects truncated PDFs', () =>
    expect(() =>
      inspectPdf({ ...file, buffer: Buffer.from('%PDF-1.7\n') }),
    ).toThrow());
  it('requires a site for ECRs', () =>
    expect(() => validateScope({ ...item, siteId: undefined })).toThrow());
  it('rejects a site on a company challan', () =>
    expect(() =>
      validateScope({ ...item, type: 'GST_PAID_CHALLAN' }),
    ).toThrow());
  it('accepts multiple salary proof batches', () =>
    expect(() =>
      validateScope({
        ...item,
        type: 'SALARY_PAYMENT_PROOF',
        kind: 'SUPPLEMENTARY',
      }),
    ).not.toThrow());
  it('requires a prior file for revisions', () =>
    expect(() => validateScope({ ...item, kind: 'REVISED' })).toThrow());
  it('keeps supplementary uploads separate', () =>
    expect(() =>
      validateScope({ ...item, kind: 'SUPPLEMENTARY', replacesId: 5 }),
    ).toThrow());
  it('binds preview receipts to the user and file', () => {
    const store = new DocumentStorage(),
      token = store.token(1, 'abc');
    expect(store.valid(token, 1, 'abc')).toBe(true);
    expect(store.valid(token, 2, 'abc')).toBe(false);
    expect(store.valid(token, 1, 'def')).toBe(false);
  });
  it('expires preview receipts', () => {
    jest.useFakeTimers();
    try {
      const store = new DocumentStorage(),
        token = store.token(1, 'abc');
      jest.advanceTimersByTime(900001);
      expect(store.valid(token, 1, 'abc')).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

it('separates an ESIC portal trailer', () => {
  const body = '%PDF-1.7\nstartxref\n20\n%%EOF';
  const sample = Buffer.from(
    body + '\n<!DOCTYPE html PUBLIC "XHTML"><html>ESIC Contribution</html>',
  );
  expect(pdfContent(sample).toString()).toBe(body);
});
it('rejects unidentified trailing data', () =>
  expect(() => pdfContent(Buffer.from('%%EOF unrelated'))).toThrow());
