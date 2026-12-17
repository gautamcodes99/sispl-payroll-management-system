import { ageGroup, cutoff, dashboard } from './billing-dashboard.rules';
import { BillingDashboardService } from './billing-dashboard.service';
import { BillingDashboardRepository } from './billing-dashboard.repository';
import { InvoiceRepository } from './invoice.repository';
import { BadRequestException, NotFoundException } from '@nestjs/common';
type Row = Parameters<typeof dashboard>[0][number];
const today = '2026-12-16';
const row: Row = {
  id: 1,
  invoiceNumber: 'A',
  invoiceDate: '2026-11-30',
  billingMonth: '2026-11',
  siteId: 1,
  siteName: 'Test',
  descriptionId: 1,
  description: 'Work',
  status: 'PENDING',
  outstandingDays: 16,
  payment: null,
  taxableAmount: '100.00',
  gstAmount: '18.00',
  totalAmount: '118.00',
  tdsAmount: '2.00',
  netReceivable: '116.00',
  receivedAmount: '0.00',
  outstandingAmount: '116.00',
};
const received: Row = {
  ...row,
  id: 2,
  status: 'RECEIVED',
  receivedAmount: '116.00',
  outstandingAmount: '0.00',
  outstandingDays: null,
  payment: { receivedDate: '2026-12-15', utr: 'private', remarks: null },
};
describe('Billing dashboard', () => {
  it('returns zero totals without invoices', () =>
    expect(dashboard([], today).summary.totalAmount).toBe('0.00'));
  it('omits cancelled invoices from every section', () => {
    expect(dashboard([{ ...row, status: 'CANCELLED' }], today)).toEqual(
      dashboard([], today),
    );
  });
  it('separates collections from gross billing', () => {
    const d = dashboard([row, received], today);
    expect(d.summary).toMatchObject({
      count: 2,
      receivedCount: 1,
      pendingCount: 1,
      receivedAmount: '116.00',
      outstandingAmount: '116.00',
      netReceivable: '232.00',
      totalAmount: '236.00',
      gstAmount: '36.00',
      tdsAmount: '4.00',
    });
    expect(d.trend).toEqual([
      { month: '2026-11', billed: '236.00', collected: '0.00' },
      { month: '2026-12', billed: '0.00', collected: '116.00' },
    ]);
    expect(d.ageing[0].count).toBe(1);
    expect(JSON.stringify(d)).not.toContain('private');
  });
  it('preserves paise above safe integer limits', () => {
    const r = { ...row, totalAmount: '9007199254740991.23' };
    expect(dashboard([r, r], today).summary.totalAmount).toBe(
      '18014398509481982.46',
    );
  });
  it('keeps renamed descriptors and same-name sites separate', () => {
    const d = dashboard(
      [row, { ...row, id: 2, siteId: 2, description: 'Old' }],
      today,
    );
    expect(d.sites).toHaveLength(2);
    expect(d.descriptions).toHaveLength(2);
  });
  it('limits recent records and orders receipts by received date', () => {
    const d = dashboard(
      [
        ...Array.from({ length: 6 }, (_, i) => ({ ...received, id: i + 1 })),
        {
          ...received,
          id: 7,
          payment: { ...received.payment!, receivedDate: today },
        },
      ],
      today,
    );
    expect(d.recentInvoices).toHaveLength(5);
    expect(d.recentPayments).toHaveLength(5);
    expect(d.recentPayments[0].id).toBe(7);
  });
  it.each([
    [0, 0],
    [30, 0],
    [31, 1],
    [60, 1],
    [61, 2],
    [90, 2],
    [91, 3],
  ])('age %i falls in bucket %i', (days, index) =>
    expect(ageGroup(days)).toBe(index),
  );
});
describe('Pending invoice reminders', () => {
  it('uses invoice age, including leap day', () =>
    expect(cutoff(true, 1, '2024-03-01')).toBe('2024-02-29'));
  it('uses the configured interval', () =>
    expect(cutoff(true, 16, today)).toBe('2026-11-30'));
  it('does not send disabled reminders', () =>
    expect(cutoff(false, 1, today)).toBeNull());
  it('does not assume a missing interval', () =>
    expect(cutoff(true, null, today)).toBeNull());
  it('handles very large intervals', () =>
    expect(cutoff(true, 2147483647, today)).toBeNull());
  it('limits read operations to the signed-in user', async () => {
    const mark = jest.fn().mockResolvedValue(false);
    const service = new BillingDashboardService(
      {} as InvoiceRepository,
      { mark } as unknown as BillingDashboardRepository,
    );
    await expect(service.mark(3, 0)).rejects.toThrow(BadRequestException);
    expect(mark).not.toHaveBeenCalled();
    await expect(service.mark(3, 8)).rejects.toThrow(NotFoundException);
    expect(mark).toHaveBeenCalledWith(3, expect.any(String), 8);
  });
});
