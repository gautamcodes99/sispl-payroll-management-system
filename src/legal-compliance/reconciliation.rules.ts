import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ComplianceMatch } from '@prisma/client';
export type Scheme = 'EPF_ECR' | 'ESIC_ECR';
export type Entry = {
  identifier: string | null;
  name: string;
  wages: number;
  employeeContribution: number;
  gross?: number;
  employerContribution?: number;
  days?: number;
  ncpDays?: number;
  snapshotId?: number;
  employeeId?: number;
  fileId?: number;
  row?: number;
};
export type Comparison = {
  identifier: string | null;
  result: ComplianceMatch;
  expected: Entry | null;
  reported: Entry | null;
  differences: string[];
};
const numeric = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
export function confirmedRows(
  value: unknown,
  scheme: Scheme,
  siteId: number,
  month: string,
  fileId: number,
): Entry[] {
  const data = value as Record<string, unknown> | null;
  if (
    !data ||
    data.companyMatched !== true ||
    data.type !== scheme ||
    data.siteId !== siteId ||
    data.month !== month ||
    !Array.isArray(data.rows) ||
    !data.rows.length
  ) {
    throw new ConflictException(
      'Confirm the establishment, site, period and extracted ECR rows for file ' +
        fileId +
        ' before reconciliation.',
    );
  }
  return data.rows.map((v, i) => {
    if (
      !v ||
      typeof v.name !== 'string' ||
      !v.name.trim() ||
      (v.identifier !== null && typeof v.identifier !== 'string') ||
      !numeric(v.wages) ||
      !numeric(v.employeeContribution) ||
      (scheme === 'EPF_ECR'
        ? !numeric(v.gross) ||
          !numeric(v.employerContribution) ||
          !numeric(v.ncpDays)
        : !numeric(v.days))
    ) {
      throw new ConflictException(
        'Review file ' +
          fileId +
          ', row ' +
          (i + 1) +
          '. Required fields are missing or invalid.',
      );
    }
    return {
      fileId,
      row: i + 1,
      identifier: v.identifier,
      name: v.name.trim(),
      wages: v.wages,
      employeeContribution: v.employeeContribution,
      ...(scheme === 'EPF_ECR'
        ? {
            gross: v.gross,
            employerContribution: v.employerContribution,
            ncpDays: v.ncpDays,
          }
        : { days: v.days }),
    };
  });
}
function key(e: Entry, scheme: Scheme) {
  const id = e.identifier?.replace(/\s/g, '') ?? '';
  return (scheme === 'EPF_ECR' ? /^\d{12}$/ : /^\d{10}$/).test(id) &&
    !/^0+$/.test(id)
    ? id
    : null;
}
function differences(a: Entry, b: Entry, scheme: Scheme) {
  const out: string[] = [];
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase();
  if (clean(a.name) !== clean(b.name)) out.push('name');
  const fields = [
    'wages',
    'employeeContribution',
    ...(scheme === 'EPF_ECR' ? ['gross', 'employerContribution'] : ['days']),
  ] as (keyof Entry)[];
  for (const field of fields) {
    const left = a[field],
      right = b[field];
    if (
      typeof left !== 'number' ||
      typeof right !== 'number' ||
      !Number.isFinite(left) ||
      !Number.isFinite(right) ||
      !new Prisma.Decimal(left)
        .toDecimalPlaces(2)
        .equals(new Prisma.Decimal(right).toDecimalPlaces(2))
    )
      out.push(field);
  }
  return out;
}
export function reconcile(
  scheme: Scheme,
  expected: Entry[],
  reported: Entry[],
) {
  const groups = new Map<string, { pay: Entry[]; ecr: Entry[] }>();
  const items: Comparison[] = [];
  for (const side of ['pay', 'ecr'] as const) {
    for (const e of side === 'pay' ? expected : reported) {
      const id = key(e, scheme);
      if (!id) {
        items.push({
          identifier: null,
          result: 'UNIDENTIFIED',
          expected: side === 'pay' ? e : null,
          reported: side === 'ecr' ? e : null,
          differences: ['identifier'],
        });
        continue;
      }
      const g = groups.get(id) ?? { pay: [] as Entry[], ecr: [] as Entry[] };
      g[side].push(e);
      groups.set(id, g);
    }
  }
  for (const [identifier, { pay, ecr }] of groups) {
    if (pay.length > 1 || ecr.length > 1) {
      for (const a of pay)
        items.push({
          identifier,
          result: 'DUPLICATE',
          expected: a,
          reported: null,
          differences: ['identifier'],
        });
      for (const b of ecr)
        items.push({
          identifier,
          result: 'DUPLICATE',
          expected: null,
          reported: b,
          differences: ['identifier'],
        });
      continue;
    }
    const a = pay[0] ?? null,
      b = ecr[0] ?? null;
    const diff = a && b ? differences(a, b, scheme) : [];
    items.push({
      identifier,
      expected: a,
      reported: b,
      differences: diff,
      result: !a
        ? 'ADDITIONAL'
        : !b
          ? 'MISSING'
          : diff.length
            ? 'DIFFERENCE'
            : 'MATCHED',
    });
  }
  const duplicateGroups = [...groups.values()].filter(
    (g) => g.pay.length > 1 || g.ecr.length > 1,
  ).length;
  const counts: Record<ComplianceMatch, number> = {
    MATCHED: 0,
    MISSING: 0,
    ADDITIONAL: 0,
    DIFFERENCE: 0,
    DUPLICATE: 0,
    UNIDENTIFIED: 0,
  };
  for (const i of items) counts[i.result]++;
  return {
    summary: {
      scheme,
      duplicateGroups,
      payrollRows: expected.length,
      ecrRows: reported.length,
      counts,
      exceptionRows: items.length - counts.MATCHED,
    },
    items,
  };
}
