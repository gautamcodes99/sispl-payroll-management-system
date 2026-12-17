import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ValidationPipe,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  allow,
  calculate,
  dateOnly,
  financialYear,
  todayIndia,
  validateReceived,
} from './invoice.rules';
import { InvoiceDto, ReceiptDto } from './invoice.dto';
import { invoiceWhere } from './invoice.service';

const hr = UserRole.ADMIN_HR,
  admin = UserRole.SUPER_ADMIN;
describe('Invoice amounts and dates', () => {
  it('computes both taxes from the taxable amount', () => {
    const v = calculate('1000000');
    expect(
      [v.gstAmount, v.totalAmount, v.tdsAmount, v.netReceivable].map((x) =>
        x.toFixed(2),
      ),
    ).toEqual(['180000.00', '1180000.00', '20000.00', '1160000.00']);
  });
  it('rounds each tax separately to paise', () => {
    const v = calculate('10.25');
    expect(v.gstAmount.toFixed(2)).toBe('1.85');
    expect(v.tdsAmount.toFixed(2)).toBe('0.21');
    expect(v.netReceivable.toFixed(2)).toBe('11.89');
  });
  it.each(['-1', '0', '0.00', '1.001', '1e2', '9999999999999999.99', 'NaN'])(
    'rejects %s',
    (x) => expect(() => calculate(x)).toThrow(BadRequestException),
  );
  it('uses the April boundary', () => {
    expect(financialYear(dateOnly('2026-03-31'))).toBe(2025);
    expect(financialYear(dateOnly('2026-04-01'))).toBe(2026);
  });
  it('uses India midnight', () =>
    expect(todayIndia(new Date('2026-03-31T18:30:00Z'))).toBe('2026-04-01'));
  it('validates leap days', () => {
    expect(() => dateOnly('2026-02-29')).toThrow(BadRequestException);
    expect(dateOnly('2024-02-29').getUTCDate()).toBe(29);
  });
  it.each(['2026-01-01', '2026-01-06'])(
    'rejects payment outside the period %s',
    (x) =>
      expect(() =>
        validateReceived(dateOnly(x), dateOnly('2026-01-02'), '2026-01-05'),
      ).toThrow(BadRequestException),
  );
  it('allows same-day receipts', () =>
    expect(() =>
      validateReceived(
        dateOnly('2026-01-02'),
        dateOnly('2026-01-02'),
        '2026-01-02',
      ),
    ).not.toThrow());
});
describe('Invoice transitions', () => {
  it('allows HR to edit, receive or cancel a pending invoice', () => {
    allow('edit', hr, false, false);
    allow('receive', hr, false, false);
    allow('cancel', hr, false, false);
  });
  it('rejects a second payment', () =>
    expect(() => allow('receive', admin, false, true)).toThrow(
      ConflictException,
    ));
  it('locks cancelled invoices', () =>
    expect(() => allow('edit', admin, true, false)).toThrow(ConflictException));
  it('protects received invoices', () =>
    expect(() => allow('edit', hr, false, true)).toThrow(ForbiddenException));
  it('protects receipts', () =>
    expect(() => allow('correct', hr, false, true)).toThrow(
      ForbiddenException,
    ));
  it('allows admin corrections', () => {
    allow('edit', admin, false, true);
    allow('correct', admin, false, true);
  });
  it('does not cancel paid invoices', () =>
    expect(() => allow('cancel', admin, false, true)).toThrow(
      ConflictException,
    ));
  it('cannot correct a missing payment', () =>
    expect(() => allow('correct', admin, false, false)).toThrow(
      ConflictException,
    ));
  it('filters pending and received separately', () => {
    expect(invoiceWhere({ status: 'PENDING' })).toMatchObject({
      cancelledAt: null,
      payment: { is: null },
    });
    expect(invoiceWhere({ status: 'RECEIVED' })).toMatchObject({
      cancelledAt: null,
      payment: { isNot: null },
    });
  });
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  it('rejects supplied invoice status', async () => {
    await expect(
      pipe.transform(
        {
          siteId: 1,
          descriptionId: 1,
          invoiceNumber: 'A',
          invoiceDate: '2026-01-02',
          billingMonth: '2026-01',
          taxableAmount: '100',
          status: 'RECEIVED',
        },
        { type: 'body', metatype: InvoiceDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });
  const receipt = {
    expectedUpdatedAt: '2026-01-01T00:00:00.000Z',
    receivedDate: '2026-01-02',
  };
  const validateReceipt = (body: object) =>
    pipe.transform(body, { type: 'body', metatype: ReceiptDto });
  it('accepts a receipt without UTR', async () => {
    await expect(validateReceipt(receipt)).resolves.toMatchObject(receipt);
  });
  it.each(['', '   ', '000089', null])('accepts optional UTR %p', async (utr) => {
    await expect(validateReceipt({ ...receipt, utr })).resolves.toMatchObject({ utr });
  });
  it('rejects numeric UTR', async () => {
    await expect(validateReceipt({ ...receipt, utr: 42 })).rejects.toThrow(BadRequestException);
  });
  it('still requires the receipt date', async () => {
    await expect(validateReceipt({ expectedUpdatedAt: receipt.expectedUpdatedAt })).rejects.toThrow(BadRequestException);
  });
  it('rejects manual receipt amounts', async () => {
    await expect(
      pipe.transform(
        {
          expectedUpdatedAt: '2026-01-01T00:00:00.000Z',
          receivedDate: '2026-01-02',
          utr: 'ABC',
          receivedAmount: '99',
        },
        { type: 'body', metatype: ReceiptDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
