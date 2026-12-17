import { dateOnly, isoDay } from './invoice.rules';
import type { presentInvoice } from './invoice.service';

type Item = Pick<
  ReturnType<typeof presentInvoice>,
  | 'id'
  | 'invoiceNumber'
  | 'invoiceDate'
  | 'billingMonth'
  | 'siteId'
  | 'siteName'
  | 'descriptionId'
  | 'description'
  | 'status'
  | 'outstandingDays'
  | 'payment'
  | 'taxableAmount'
  | 'gstAmount'
  | 'tdsAmount'
  | 'netReceivable'
  | 'totalAmount'
  | 'receivedAmount'
  | 'outstandingAmount'
>;
const keys = [
  'taxableAmount',
  'gstAmount',
  'totalAmount',
  'tdsAmount',
  'netReceivable',
  'receivedAmount',
  'outstandingAmount',
] as const;
const paise = (amount: string) => BigInt(amount.replace('.', ''));
const money = (n: bigint) =>
  String(n / 100n) + '.' + String(n % 100n).padStart(2, '0');

function totals(rows: Item[]) {
  const sums = {} as Record<(typeof keys)[number], string>;
  for (const key of keys)
    sums[key] = money(rows.reduce((s, r) => s + paise(r[key]), 0n));
  const received = rows.filter((x) => x.status === 'RECEIVED').length;
  return {
    count: rows.length,
    pendingCount: rows.length - received,
    receivedCount: received,
    ...sums,
  };
}
function groups(rows: Item[], key: 'siteId' | 'descriptionId') {
  const groups = new Map<string, Item[]>();
  for (const r of rows) {
    // Preserve the displayed name on old invoices after a description rename.
    const k =
      key === 'siteId'
        ? String(r.siteId)
        : JSON.stringify([r.descriptionId, r.description]);
    const bucket = groups.get(k) ?? [];
    bucket.push(r);
    groups.set(k, bucket);
  }
  return Array.from(groups.values(), (group) => ({
    id: group[0][key],
    name: key === 'siteId' ? group[0].siteName : group[0].description,
    ...totals(group),
  })).sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
}
function trend(rows: Item[]) {
  const months = new Map<string, { billed: bigint; collected: bigint }>();
  function get(month: string) {
    let m = months.get(month);
    if (!m) {
      m = { billed: 0n, collected: 0n };
      months.set(month, m);
    }
    return m;
  }
  for (const row of rows) {
    get(row.billingMonth).billed += paise(row.totalAmount);
    if (row.payment)
      get(row.payment.receivedDate.slice(0, 7)).collected += paise(
        row.receivedAmount,
      );
  }
  return [...months.keys()]
    .sort()
    .map((month) => ({
      month,
      billed: money(months.get(month)!.billed),
      collected: money(months.get(month)!.collected),
    }));
}
export function ageGroup(days: number) {
  return days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3;
}
export function dashboard(input: Item[], today: string) {
  const rows = input.filter((r) => r.status !== 'CANCELLED');
  const pending = rows.filter((r) => r.status === 'PENDING');
  const recent = (r: Item) => ({
    id: r.id,
    invoiceNumber: r.invoiceNumber,
    siteId: r.siteId,
    siteName: r.siteName,
    billingMonth: r.billingMonth,
    invoiceDate: r.invoiceDate,
    description: r.description,
    status: r.status,
    totalAmount: r.totalAmount,
    netReceivable: r.netReceivable,
    receivedDate: r.payment?.receivedDate ?? null,
  });
  return {
    asOf: today,
    summary: totals(rows),
    sites: groups(rows, 'siteId'),
    descriptions: groups(rows, 'descriptionId'),
    trend: trend(rows),
    ageing: ['0–30', '31–60', '61–90', '91+'].map((label, i) => ({
      label,
      ...totals(pending.filter((r) => ageGroup(r.outstandingDays!) === i)),
    })),
    recentInvoices: rows.slice(0, 5).map(recent),
    recentPayments: rows
      .filter((r) => r.payment)
      .sort(
        (a, b) =>
          b.payment!.receivedDate.localeCompare(a.payment!.receivedDate) ||
          b.id - a.id,
      )
      .slice(0, 5)
      .map(recent),
  };
}
export function cutoff(enabled: boolean, days: number | null, today: string) {
  if (!enabled || days === null || days < 1) return null;
  const stamp = dateOnly(today).getTime() - days * 86400000;
  if (stamp < dateOnly('1000-01-01').getTime()) return null;
  return isoDay(new Date(stamp));
}
