import type { ComplianceDocumentType, ComplianceState } from '@prisma/client';
import type { DeadlinesDto } from './compliance.dto';

export const defaults: DeadlinesDto = {
  salary: 7,
  epf: 15,
  esic: 15,
  ptax: 15,
  mlwf: 15,
  gst: 20,
  gstr1: 10,
  gstr3b: 'LAST',
  reminderDays: 5,
};
export const monthDate = (month: string) => new Date(month + '-01T00:00:00Z');
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const indiaToday = () => iso(new Date(Date.now() + 330 * 60000));
export function shiftMonth(month: string, n: number) {
  const d = monthDate(month);
  d.setUTCMonth(d.getUTCMonth() + n);
  return iso(d).slice(0, 7);
}
const keys: Record<
  ComplianceDocumentType,
  Exclude<keyof DeadlinesDto, 'reminderDays'>
> = {
  SALARY_PAYMENT_PROOF: 'salary',
  EPF_ECR: 'epf',
  EPF_CHALLAN: 'epf',
  EPF_PAID_CHALLAN: 'epf',
  ESIC_ECR: 'esic',
  ESIC_PAID_CHALLAN: 'esic',
  GST_PAID_CHALLAN: 'gst',
  GSTR_1: 'gstr1',
  GSTR_3B: 'gstr3b',
  PTAX_PAID_CHALLAN: 'ptax',
  PTAX_RETURN: 'ptax',
  MLWF_PAID_CHALLAN: 'mlwf',
  MLWF_ACKNOWLEDGEMENT: 'mlwf',
};
export function schedule(
  type: ComplianceDocumentType,
  month: string,
  rules: DeadlinesDto,
) {
  const key = keys[type],
    next = shiftMonth(month, 1);
  const applicable = key !== 'mlwf' || ['06', '12'].includes(month.slice(-2));
  const last = monthDate(shiftMonth(month, 2));
  last.setUTCDate(0);
  const value = rules[key],
    day =
      value === 'LAST' ? last.getUTCDate() : Math.min(value, last.getUTCDate());
  return {
    category: key.startsWith('gst') ? 'GST' : key.toUpperCase(),
    statutoryMonth: key === 'ptax' ? next : month,
    dueDate: applicable ? next + '-' + String(day).padStart(2, '0') : null,
  };
}
export function timing(
  state: ComplianceState,
  due: string | null,
  today: string,
  days: number,
) {
  if (!due || state === 'NOT_APPLICABLE') return 'NOT_APPLICABLE';
  if (state === 'COMPLETED' || state === 'COMPLETED_WITH_REMARKS') return state;
  const remaining = (Date.parse(due) - Date.parse(today)) / 86400000;
  return remaining < 0
    ? 'OVERDUE'
    : remaining === 0
      ? 'DUE_TODAY'
      : remaining <= days
        ? 'DUE_SOON'
        : 'PENDING';
}
