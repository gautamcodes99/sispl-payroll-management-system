import type {
  ComplianceAlert,
  ComplianceDocumentType,
  ComplianceState,
} from '@prisma/client';
import { Prisma } from '@prisma/client';
import { schedule, timing, iso } from './compliance.rules';
import type { DeadlinesDto } from './compliance.dto';

export type StatusRow = {
  type: ComplianceDocumentType;
  siteId: number | null;
  state: ComplianceState;
  dueDate: string | null;
  category: string;
  statutoryMonth: string;
  deadlineStatus: string;
  fileCount: number;
  documentId: number | null;
};
export type Existing = {
  id: number;
  state: ComplianceState;
  dueDate: Date | null;
  statutoryMonth: Date;
  _count: { files: number };
};
export function statusRow(
  type: ComplianceDocumentType,
  siteId: number | null,
  month: string,
  rules: DeadlinesDto,
  today: string,
  doc?: Existing,
): StatusRow {
  const plan = schedule(type, month, rules);
  const state: ComplianceState = !plan.dueDate
    ? 'NOT_APPLICABLE'
    : (doc?.state ?? 'PENDING');
  const dueDate =
    state === 'NOT_APPLICABLE'
      ? null
      : doc?.dueDate
        ? iso(doc.dueDate)
        : plan.dueDate;
  return {
    type,
    siteId,
    state,
    dueDate,
    category: plan.category,
    statutoryMonth: doc
      ? iso(doc.statutoryMonth).slice(0, 7)
      : plan.statutoryMonth,
    deadlineStatus: timing(state, dueDate, today, rules.reminderDays),
    documentId: doc?.id ?? null,
    fileCount: doc?._count.files ?? 0,
  };
}
export function tally(rows: StatusRow[]) {
  let completed = 0,
    pending = 0,
    overdue = 0,
    reviewRequired = 0;
  for (const row of rows) {
    if (row.state === 'NOT_APPLICABLE') continue;
    if (row.state === 'COMPLETED' || row.state === 'COMPLETED_WITH_REMARKS')
      completed++;
    else if (row.state === 'REVIEW_REQUIRED') reviewRequired++;
    else if (row.deadlineStatus === 'OVERDUE') overdue++;
    else pending++;
  }
  const required = completed + pending + overdue + reviewRequired;
  return {
    required,
    completed,
    pending,
    overdue,
    reviewRequired,
    completionPercent: required
      ? Math.round((completed * 100) / required)
      : null,
  };
}
export function alerts(row: StatusRow): ComplianceAlert[] {
  const result: ComplianceAlert[] = [];
  if (row.state === 'REVIEW_REQUIRED') result.push('REVIEW_REQUIRED');
  if (
    row.deadlineStatus === 'OVERDUE' ||
    row.deadlineStatus === 'DUE_TODAY' ||
    row.deadlineStatus === 'DUE_SOON'
  )
    result.push(row.deadlineStatus);
  return result;
}
export const paymentTypes: ComplianceDocumentType[] = [
  'EPF_PAID_CHALLAN',
  'ESIC_PAID_CHALLAN',
  'PTAX_PAID_CHALLAN',
  'GST_PAID_CHALLAN',
  'MLWF_PAID_CHALLAN',
];
type Payment = {
  amount: Prisma.Decimal;
  document: { type: ComplianceDocumentType; salaryMonth: Date };
};
export function totals(rows: Payment[], month: string, category?: string) {
  const values: Record<string, string | null> = {};
  for (const type of paymentTypes) {
    const key = type.split('_')[0];
    if (category && key !== category) continue;
    const matches = rows.filter(
      (r) =>
        r.document.type === type &&
        iso(r.document.salaryMonth).slice(0, 7) === month,
    );
    values[key] = matches.length
      ? matches
          .reduce((a, b) => a.plus(b.amount), new Prisma.Decimal(0))
          .toFixed(2)
      : null;
  }
  return values;
}

export function financialYear(month: string) {
  const start =
    Number(month.slice(0, 4)) - (Number(month.slice(-2)) < 4 ? 1 : 0);
  return start + '-' + (start + 1);
}
