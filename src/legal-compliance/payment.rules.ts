import { ConflictException } from '@nestjs/common';
import type { ComplianceDocumentType, ComplianceState } from '@prisma/client';
import { indiaToday } from './compliance.rules';

export const paidTypes: ComplianceDocumentType[] = [
  'EPF_PAID_CHALLAN',
  'ESIC_PAID_CHALLAN',
  'PTAX_PAID_CHALLAN',
  'GST_PAID_CHALLAN',
  'MLWF_PAID_CHALLAN',
];
export const evidenceTypes: ComplianceDocumentType[] = [
  ...paidTypes,
  'EPF_CHALLAN',
  'PTAX_RETURN',
  'MLWF_ACKNOWLEDGEMENT',
];
export type Evidence = {
  type?: string | null;
  registration?: string | null;
  companyMatched?: boolean | null;
  statutoryMonth?: string | null;
  reference?: string | null;
  bankReference?: string | null;
  paidOn?: string | null;
  amount?: number | null;
  paymentType?: string | null;
  paymentEvidence?: boolean;
  method?: string;
  warnings?: string[];
};
export type Source = {
  manual?: boolean;
  hasPayment?: boolean;
  id: number;
  documentId: number;
  type: ComplianceDocumentType;
  month: string;
  data: Evidence;
  state: ComplianceState;
};
export type Decision = {
  reason: string;
  matchedId?: number;
  payment?: {
    transactionKey: string;
    challanNumber: string;
    bankReference: string;
    paidOn: Date;
    amount: number;
    isPartial: boolean;
  };
};
const clean = (v: string | null | undefined) =>
  (v ?? '').trim().toUpperCase().replace(/\s/g, '');
export function usableDate(v: string | null | undefined) {
  if (!v || !/^\d{4}-\d\d-\d\d$/.test(v) || !Number.isFinite(Date.parse(v)))
    return false;
  return new Date(v).toISOString().slice(0, 10) === v && v <= indiaToday();
}
function issue(f: Source) {
  const d = f.data;
  if (d.type !== f.type || d.companyMatched !== true || !clean(d.registration))
    return 'CHECK_COMPANY_OR_TYPE';
  if (d.statutoryMonth !== f.month) return 'CHECK_PERIOD';
  if (
    d.method !== 'TEXT' ||
    !Array.isArray(d.warnings) ||
    d.warnings.some(
      (w) => !(w === 'CHECK_PAYMENT_CONFIRMATION' && f.type === 'EPF_CHALLAN'),
    )
  )
    return 'CHECK_DOCUMENT';
  if (!clean(d.reference) || !clean(d.bankReference)) return 'CHECK_REFERENCES';
  if (!usableDate(d.paidOn)) return 'CHECK_DATE';
  if (
    typeof d.amount !== 'number' ||
    !Number.isFinite(d.amount) ||
    d.amount <= 0 ||
    d.amount > 999999999999 ||
    Number(d.amount.toFixed(2)) !== d.amount
  )
    return 'CHECK_AMOUNT';
  return null;
}
export function transactionKey(type: string, bank: string) {
  return type.split('_')[0] + ':' + clean(bank);
}
export function assessPayment(f: Source, all: Source[]): Decision {
  const d = f.data;
  const bad = issue(f);
  if (bad) return { reason: bad };
  if (!paidTypes.includes(f.type)) return { reason: 'SUPPORTING_ONLY' };
  if (f.type !== 'PTAX_PAID_CHALLAN' && d.paymentEvidence !== true)
    return { reason: 'NO_PAYMENT_EVIDENCE' };
  const epf = f.type === 'EPF_PAID_CHALLAN';
  if (epf && !['part', 'full'].includes(d.paymentType?.toLowerCase() ?? ''))
    return { reason: 'CHECK_PAYMENT_TYPE' };
  const isPartial = epf && d.paymentType?.toLowerCase() === 'part';
  const duplicate = all.filter(
    (x) => x.type === f.type && clean(x.data.reference) === clean(d.reference),
  );
  if (
    duplicate.length > 1 &&
    (!isPartial ||
      duplicate.some((s) => s.data.paymentType?.toLowerCase() !== 'part'))
  )
    return { reason: 'REPEATED_CHALLAN' };
  const partner = epf
    ? 'EPF_CHALLAN'
    : f.type === 'PTAX_PAID_CHALLAN'
      ? 'PTAX_RETURN'
      : null;
  let matchedId: number | undefined;
  if (partner) {
    const candidates = all.filter(
      (x) =>
        x.type === partner &&
        (epf
          ? clean(x.data.reference) === clean(d.reference)
          : clean(x.data.bankReference) === clean(d.bankReference)),
    );
    if (candidates.length !== 1)
      return {
        reason: candidates.length ? 'AMBIGUOUS_SUPPORT' : 'AWAITING_SUPPORT',
      };
    const other = candidates[0],
      a = other.data;
    if (
      issue(other) ||
      other.month !== f.month ||
      clean(a.registration) !== clean(d.registration) ||
      clean(a.bankReference) !== clean(d.bankReference) ||
      a.paidOn !== d.paidOn ||
      a.amount !== d.amount
    )
      return { reason: 'SUPPORT_MISMATCH' };
    matchedId = other.id;
  }
  return {
    reason: isPartial ? 'PART_PAYMENT' : 'MATCHED',
    matchedId,
    payment: {
      transactionKey: transactionKey(f.type, d.bankReference!),
      challanNumber: clean(d.reference),
      bankReference: clean(d.bankReference),
      paidOn: new Date(d.paidOn!),
      amount: d.amount!,
      isPartial,
    },
  };
}
export function evaluate(files: Source[]) {
  const results = new Map<number, Decision>();
  const keys = new Set<string>();
  const references = new Set<string>();
  for (const f of files) {
    if (!paidTypes.includes(f.type) || !clean(f.data.bankReference)) continue;
    const key = transactionKey(f.type, f.data.bankReference!);
    if (references.has(key))
      throw new ConflictException(
        'Duplicate payment reference. Check history or use a revision.',
      );
    references.add(key);
  }
  for (const f of files) {
    if (!paidTypes.includes(f.type)) continue;
    const decision = assessPayment(f, files);
    if (decision.payment) {
      if (keys.has(decision.payment.transactionKey))
        throw new ConflictException(
          'Duplicate bank reference. Review the existing payment.',
        );
      keys.add(decision.payment.transactionKey);
      if (decision.matchedId)
        results.set(decision.matchedId, { reason: 'MATCHED', matchedId: f.id });
    }
    results.set(f.id, decision);
  }
  return results;
}
