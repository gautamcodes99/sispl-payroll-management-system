import { assessPayment, evaluate, usableDate } from './payment.rules';
import type { Source, Evidence } from './payment.rules';
const receipt: Source = {
  id: 1,
  documentId: 1,
  state: 'REVIEW_REQUIRED',
  month: '2025-12',
  type: 'EPF_PAID_CHALLAN',
  data: {
    companyMatched: true,
    type: 'EPF_PAID_CHALLAN',
    registration: 'EXAMPLE01',
    statutoryMonth: '2025-12',
    paymentEvidence: true,
    method: 'TEXT',
    paymentType: 'Full',
    amount: 1250.25,
    paidOn: '2026-01-14',
    bankReference: '0000123',
    reference: '00111',
    warnings: [],
  },
};
const challan: Source = {
  ...receipt,
  id: 2,
  documentId: 2,
  type: 'EPF_CHALLAN',
  data: {
    ...receipt.data,
    type: 'EPF_CHALLAN',
    warnings: ['CHECK_PAYMENT_CONFIRMATION'],
    paymentEvidence: false,
  },
};
const decide = (patch: Evidence) => {
  const f = { ...receipt, data: { ...receipt.data, ...patch } };
  return assessPayment(f, [f, challan]);
};
describe('Statutory payment evidence', () => {
  it('counts one payment for two EPF files', () =>
    expect(
      [...evaluate([receipt, challan]).values()].filter((i) => i.payment),
    ).toHaveLength(1));
  it('retains leading zeros', () =>
    expect(decide({}).payment?.transactionKey).toBe('EPF:0000123'));
  it('matches independently of order', () =>
    expect(evaluate([challan, receipt]).get(1)?.matchedId).toBe(2));
  it('does not pay from a generated challan', () =>
    expect(assessPayment(challan, [challan]).payment).toBeUndefined());
  it('requires the EPF supporting challan', () =>
    expect(assessPayment(receipt, [receipt]).reason).toBe('AWAITING_SUPPORT'));
  it('keeps partial receipts separate', () =>
    expect(decide({ paymentType: 'Part' }).payment?.isPartial).toBe(true));
  it('detects an incorrect TRRN', () =>
    expect(decide({ reference: '2222' }).payment).toBeUndefined());
  it('detects an incorrect CRN', () =>
    expect(decide({ bankReference: '333' }).reason).toBe('SUPPORT_MISMATCH'));
  it('detects a one-paise difference', () =>
    expect(decide({ amount: 1250.26 }).reason).toBe('SUPPORT_MISMATCH'));
  it('detects mismatched payment dates', () =>
    expect(decide({ paidOn: '2026-01-13' }).reason).toBe('SUPPORT_MISMATCH'));
  it('detects an incorrect employer', () =>
    expect(decide({ companyMatched: false }).payment).toBeUndefined());
  it('checks the period', () =>
    expect(decide({ statutoryMonth: '2026-01' }).reason).toBe('CHECK_PERIOD'));
  it('holds OCR for manual review', () =>
    expect(decide({ method: 'OCR' }).payment).toBeUndefined());
  it('blocks a future date', () =>
    expect(usableDate('2999-01-01')).toBe(false));
  it('blocks a nonexistent date', () =>
    expect(usableDate('2025-02-29')).toBe(false));
  it('requires positive amounts', () =>
    expect(decide({ amount: 0 }).payment).toBeUndefined());
  it('does not accept an unsuccessful transaction', () =>
    expect(decide({ paymentEvidence: false }).payment).toBeUndefined());
  it('holds duplicate supporting files', () =>
    expect(assessPayment(receipt, [receipt, challan, challan]).reason).toBe(
      'AMBIGUOUS_SUPPORT',
    ));
  it('excludes repeated challan references', () =>
    expect(assessPayment(receipt, [receipt, receipt, challan]).reason).toBe(
      'REPEATED_CHALLAN',
    ));
  const esi: Source = {
    ...receipt,
    type: 'ESIC_PAID_CHALLAN',
    data: { ...receipt.data, type: 'ESIC_PAID_CHALLAN' },
  };
  it('recognizes an ESIC transaction', () =>
    expect(assessPayment(esi, [esi]).payment?.amount).toBe(1250.25));
  it('blocks duplicate bank references across distinct receipts', () =>
    expect(() =>
      evaluate([
        esi,
        { ...esi, id: 4, data: { ...esi.data, reference: 'OTHER' } },
      ]),
    ).toThrow());
  it('does not count a GST deposit request', () => {
    const f: Source = {
      ...receipt,
      type: 'GST_PAID_CHALLAN',
      data: {
        ...receipt.data,
        type: 'GST_PAID_CHALLAN',
        warnings: ['GENERATED_ONLY'],
        paymentEvidence: false,
      },
    };
    expect(assessPayment(f, [f]).payment).toBeUndefined();
  });
  it('matches PTAX by CIN rather than return filing reference', () => {
    const f: Source = {
      ...receipt,
      type: 'PTAX_PAID_CHALLAN',
      data: { ...receipt.data, type: 'PTAX_PAID_CHALLAN' },
    };
    const ret: Source = {
      ...challan,
      type: 'PTAX_RETURN',
      data: { ...receipt.data, type: 'PTAX_RETURN', reference: 'ABC' },
    };
    expect(assessPayment(f, [f, ret]).matchedId).toBe(2);
  });
  it('does not treat an MLWF acknowledgement as a second payment', () =>
    expect(
      assessPayment(
        {
          ...receipt,
          type: 'MLWF_ACKNOWLEDGEMENT',
          data: { ...receipt.data, type: 'MLWF_ACKNOWLEDGEMENT' },
        },
        [],
      ).payment,
    ).toBeUndefined());
});
