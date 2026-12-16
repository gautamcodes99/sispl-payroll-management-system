const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
function month(v) {
  const m = v?.match(/([A-Za-z]{3}|\d{2})[-/ ]*(\d{4})/);
  if (!m) return null;
  const n = Number(m[1]) || months.indexOf(m[1].toUpperCase()) + 1;
  return n > 0 && n <= 12 ? m[2] + '-' + String(n).padStart(2, '0') : null;
}
function date(v) {
  const m = v?.match(/(\d{2})[-/ ]([A-Za-z]{3}|\d{2})[-/ ](\d{4})/);
  if (!m) return null;
  const out = month(m[2] + '-' + m[3]) + '-' + m[1];
  return Number.isFinite(Date.parse(out)) &&
    new Date(out).toISOString().startsWith(out)
    ? out
    : null;
}
const number = (v) =>
  v != null &&
  /^[\d,]+(?:\.\d+)?$/.test(v) &&
  Number.isFinite(Number(v.replaceAll(',', '')))
    ? Number(v.replaceAll(',', ''))
    : null;
function members(pages, pf) {
  const rows = [];
  for (const p of pages) {
    const anchors = p.filter(
      ([x, , t]) => (pf ? x >= 20 && x < 40 : x < 15) && /^\d+$/.test(t),
    );
    anchors.forEach(([, y, no], i) => {
      const band = p.filter(
        ([, b]) =>
          b >= (i ? (anchors[i - 1][1] + y) / 2 : y - 14) &&
          b < (i + 1 < anchors.length ? (anchors[i + 1][1] + y) / 2 : y + 15),
      );
      const get = (l, r) =>
        band
          .filter(([x]) => x >= l && x < r)
          .map((a) => a[2])
          .join(' ');
      const num = (l, r) => number(get(l, r));
      if (pf) {
        const eps = num(630, 690),
          er = num(690, 750);
        rows.push({
          serial: Number(no),
          identifier: get(42, 120) || null,
          name: get(120, 228),
          repositoryName: get(228, 335),
          gross: num(335, 397),
          wages: num(397, 456),
          epsWages: num(456, 512),
          edliWages: num(512, 570),
          employeeContribution: num(570, 630),
          eps,
          er,
          employerContribution: eps === null || er === null ? null : eps + er,
          ncpDays: num(796, 830),
        });
      } else
        rows.push({
          serial: Number(no),
          identifier: get(95, 165) || null,
          name: get(165, 350),
          days: num(350, 400),
          wages: num(400, 475),
          employeeContribution: num(475, 545),
        });
    });
  }
  return rows;
}
export function parse({ pages, ocr }) {
  const s = pages
    .flat()
    .map((a) => a[2])
    .join(' ')
    .replace(/\s+/g, ' ');
  const find = (re) => s.match(re)?.[1]?.trim() || null;
  const money = (re) => number(find(re));
  const warn = [];
  const r = {
    method: ocr ? 'OCR' : 'TEXT',
    pages: pages.length,
    ocrPages: ocr,
    type: null,
    kind: null,
    registration: null,
    statutoryMonth: null,
    amount: null,
    paidOn: null,
    reference: null,
    warnings: warn,
  };
  if (ocr) warn.push('CHECK_OCR');
  if (/test data|Returns POC|proof of concept/i.test(s))
    warn.push('TEST_DOCUMENT');
  const pf = /RETURN STATEMENT/i.test(s) && /PROVIDENT FUND/i.test(s);
  if (pf || /Contribution History Of/i.test(s)) {
    const rows = members(pages, pf);
    const sum = (k) =>
      rows.reduce((a, b) => a + Math.round(b[k] * 100), 0) / 100;
    if (pf) {
      Object.assign(r, {
        type: 'EPF_ECR',
        registration: find(/Establishment Id\s*:?\s*([A-Z0-9]+)/i),
        reference: find(/Return File Id\s*(\d+)/i),
        statutoryMonth: month(find(/Return\s*\)\s*:\s*([A-Z]{3}\s*\d{4})/i)),
        kind: /Supplementary Return/i.test(s)
          ? 'SUPPLEMENTARY'
          : /Regular Return/i.test(s)
            ? 'ORIGINAL'
            : /Revised Return/i.test(s)
              ? 'REVISED'
              : null,
        memberCount: money(/Total Members (\d+)/i),
        remarks: find(/Remarks (.{1,90}?) Contribution and Remittance/i),
        uploadedOn: date(find(/Uploaded Date Time (\S+)/i)),
        employee: money(/Total EPF Contribution ([\d,]+)/i),
        eps: money(/Total EPS Contribution ([\d,]+)/i),
        er: money(/Total EPF-EPS Contribution ([\d,]+)/i),
      });
      if (
        rows.length !== r.memberCount ||
        sum('employeeContribution') !== r.employee ||
        sum('eps') !== r.eps ||
        sum('er') !== r.er
      )
        warn.push('TOTAL_MISMATCH');
    } else {
      const m = s.match(
        /Total Monthly Wages ([\d.,]+) ([\d.,]+) ([\d.,]+) ([\d.,]+) ([\d.,]+)/i,
      );
      Object.assign(r, {
        type: 'ESIC_ECR',
        registration: find(/History Of (\d+)/i),
        statutoryMonth: month(find(/History Of \d+ for (\w{3}\s*\d{4})/i)),
        employee: number(m?.[1]),
        employer: number(m?.[2]),
        totalContribution: number(m?.[3]),
        totalWages: number(m?.[5]),
        memberCount: rows.length,
      });
      if (
        sum('employeeContribution') !== r.employee ||
        sum('wages') !== r.totalWages ||
        r.employee + r.employer !== r.totalContribution
      )
        warn.push('TOTAL_MISMATCH');
    }
    const fields = pf
      ? [
          'wages',
          'gross',
          'employeeContribution',
          'employerContribution',
          'ncpDays',
        ]
      : ['wages', 'days', 'employeeContribution'];
    if (
      !rows.length ||
      rows.some(
        (v, i) =>
          v.serial !== i + 1 || !v.name || fields.some((k) => v[k] === null),
      )
    )
      warn.push('INCOMPLETE_ROWS');
    r.rows = rows;
  } else if (/TRRN\s*:/i.test(s)) {
    const receipt = /Payment Confirmation Receipt/i.test(s);
    Object.assign(r, {
      type: receipt ? 'EPF_PAID_CHALLAN' : 'EPF_CHALLAN',
      registration: find(/(?:Establishment ID|Code)\s*:\s*([A-Z0-9]+)/i),
      reference: find(/TRRN\s*:\s*(\d+)/i),
      bankReference: find(/CRN\s*:\s*(\d+)/i),
      statutoryMonth: month(find(/wage month\s*:\s*([A-Z]{3}[- ]\d{4})/i)),
      amount: money(/(?:Grand Total|Total Amount \(Rs\))\s*:\s*([\d,.]+)/i),
      paidOn: date(
        find(
          /(?:Payment Confirmation Date|CRN\s*:\s*\d+ Date)\s*:?\s*(\d{2}-\w{3}-\d{4})/i,
        ),
      ),
      paymentType: find(/Payment type\s*:\s*(Part|Full)/i),
      subscribers: money(/Total Subscribers\s*:\s*(\d+)/i),
      paymentEvidence: receipt && /Payment Confirmed/i.test(s),
    });
    if (!r.paymentEvidence) warn.push('CHECK_PAYMENT_CONFIRMATION');
  } else if (/Online Challan Form/i.test(s) && /Employer.s Code/i.test(s)) {
    Object.assign(r, {
      type: 'ESIC_PAID_CHALLAN',
      registration: find(/Employer.s Code No\s*:\s*(\d+)/i),
      reference: find(/Challan Number\s*:\s*(\d+)/i),
      bankReference: find(/Transaction Number\s*:\s*(\d+)/i),
      statutoryMonth: month(find(/Challan Period:\s*(\S+)/i)),
      amount: money(/Amount Paid:\s*([\d,.]+)/i),
      paidOn: date(find(/Challan Submitted Date\s*:?\s*(\S+)/i)),
      paymentEvidence: /Transaction Completed Successfully/i.test(s),
    });
  } else if (/Maharashtra Labour Welfare Board/i.test(s)) {
    Object.assign(r, {
      type: 'MLWF_ACKNOWLEDGEMENT',
      reference: find(/Transaction Id\s*[:1|]?\s+(\d{4,})/i),
      bankReference: find(/Payment Transaction Id\s*:\s*(\w+)/i),
      amount: money(/Amount\s*\(in INR\)\s*:\s*([\d,.]+)/i),
      paidOn: date(find(/Payment Date\s*:\s*(\S+)/i)),
      paymentEvidence: /Payment Status\s*:\s*Success/i.test(s),
    });
  } else if (/GST PMT/i.test(s)) {
    Object.assign(r, {
      type: 'GST_PAID_CHALLAN',
      registration: find(/GSTIN:\s*(\w+)/i),
      reference: find(/CPIN:\s*(\d+)/i),
      amount: money(/Total Amount\s+([\d,.]+)/i),
      paidOn: date(find(/Payment Date\s*:?\s*(\d{2}.\d{2}.\d{4})/i)),
      bankReference: find(/\bCIN\s*:?\s*([A-Z0-9]{8,})\b/i),
    });
    r.paymentEvidence = !!(r.paidOn && r.bankReference);
    if (!r.paymentEvidence) warn.push('GENERATED_ONLY');
  } else if (
    /Profession Tax|PROFESSION TAX R.C.|Professions, Trades/i.test(s)
  ) {
    const ret = /Electronic Return/i.test(s);
    const period = date(
      find(/(?:Period From|From) (\d{2}[-/][\w]+[-/]\d{4})/i),
    );
    const cin = find(/\b(\d{20})\b/);
    Object.assign(r, {
      type: ret ? 'PTAX_RETURN' : 'PTAX_PAID_CHALLAN',
      registration: find(/\b(\d{11}P)\b/i),
      statutoryMonth: period?.slice(0, 7) ?? null,
      reference: ret ? find(/Transaction Id (\d+)/i) : find(/GRN (\w+)/i),
      bankReference: cin,
      amount: money(/(?:Tax Amount|AMOUNT OF TAX) ([\d,.]+)/i),
      paidOn: date(
        find(
          ret
            ? /\b\d{20} [\d,.]+ (\d{2}\/\d{2}\/\d{4})/
            : /Bank Date (?:RBI Date )?(\d{2}\/\d{2}\/\d{4})/i,
        ),
      ),
    });
    if (/Not Verified with RBI/i.test(s))
      warn.push('BANK_VERIFICATION_PENDING');
  } else {
    r.type = /GSTR[- ]?3B\b/i.test(s)
      ? 'GSTR_3B'
      : /GSTR[- ]?1\b/i.test(s)
        ? 'GSTR_1'
        : null;
    if (r.type) {
      r.registration = find(/\b(\d{2}[A-Z0-9]{13})\b/i);
      r.reference = find(/\bARN\s*:?\s*([A-Z0-9]{10,})/i);
    }
    warn.push('MANUAL_REVIEW');
  }
  if (!r.statutoryMonth) warn.push('CHECK_PERIOD');
  if (!r.registration) warn.push('CHECK_COMPANY');
  return r;
}
