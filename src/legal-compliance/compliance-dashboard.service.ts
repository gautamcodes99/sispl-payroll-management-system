import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { documentTypes, siteTypes } from './compliance.dto';
import type { DeadlinesDto, ScopeDto } from './compliance.dto';
import {
  monthDate,
  shiftMonth,
  indiaToday,
  schedule,
  defaults,
} from './compliance.rules';
import { ComplianceDashboardRepository } from './compliance-dashboard.repository';
import {
  tally,
  totals,
  statusRow,
  alerts,
  financialYear,
} from './compliance-dashboard.rules';
import type { StatusRow } from './compliance-dashboard.rules';
type Inputs = Awaited<ReturnType<ComplianceDashboardRepository['view']>>;
export function summarize(
  input: Inputs,
  month: string,
  today: string,
  category?: string,
) {
  const rules = (input.setting?.value as unknown as DeadlinesDto) ?? defaults;
  const key = (site: number | null, type: string) => site + '/' + type;
  const docs = new Map(input.documents.map((d) => [key(d.siteId, d.type), d]));
  const requirements = new Map(
    input.checklist.map((c) => [key(c.siteId, c.itemCode), c.requirement]),
  );
  const configured = new Set(input.checklist.map((c) => c.siteId));
  const shared = new Map<string, StatusRow>();
  const siteWise = input.sites.map((site) => {
    const needed: StatusRow[] = [];
    for (const type of documentTypes) {
      if (requirements.get(key(site.id, type)) !== 'REQUIRED') continue;
      const id = siteTypes.includes(type) ? site.id : null;
      const k = key(id, type);
      const row =
        shared.get(k) ?? statusRow(type, id, month, rules, today, docs.get(k));
      if (
        row.state === 'NOT_APPLICABLE' ||
        (category && category !== row.category)
      )
        continue;
      needed.push(row);
      shared.set(k, row);
    }
    const reports = category
      ? []
      : input.checklist
          .filter(
            (i) =>
              i.siteId === site.id &&
              i.requirement === 'REQUIRED' &&
              i.itemCode.startsWith('REPORT:'),
          )
          .map((i) => i.itemCode);
    return {
      site,
      configured: configured.has(site.id),
      ...tally(needed),
      reportRequirements: reports,
      documents: needed,
    };
  });
  const rows = [...shared.values()].sort((a, b) =>
    a.dueDate!.localeCompare(b.dueDate!),
  );
  const byCategory = [...new Set(rows.map((r) => r.category))].map((c) => ({
    category: c,
    ...tally(rows.filter((r) => r.category === c)),
  }));
  return { overview: tally(rows), byCategory, siteWise, rows };
}
@Injectable()
export class ComplianceDashboardService {
  constructor(private readonly repo: ComplianceDashboardRepository) {}
  async get(q: ScopeDto & { category?: string; financialYear?: string }) {
    const { month, siteId, category } = q;
    const year = financialYear(month);
    if (q.financialYear && q.financialYear !== year)
      throw new BadRequestException(
        'Salary month falls outside the selected financial year.',
      );
    const today = indiaToday();
    const months = Array.from({ length: 6 }, (_, i) =>
      shiftMonth(month, i - 5),
    );
    const types = documentTypes.filter(
      (t) => !category || schedule(t, month, defaults).category === category,
    );
    const { inputs, payments, recent, reconciliations } =
      await this.repo.dashboard(
        monthDate(month),
        monthDate(months[0]),
        types,
        siteId,
      );
    if (siteId && !inputs.sites.length)
      throw new NotFoundException('Site not found.');
    const { overview, byCategory, siteWise, rows } = summarize(
      inputs,
      month,
      today,
      category,
    );
    const trend = months.map((m) => ({
      salaryMonth: m,
      paid: totals(payments, m, category),
    }));
    return {
      salaryMonth: month,
      financialYear: year,
      completionBasis: 'REQUIRED_STATUTORY_DOCUMENTS',
      asOf: today,
      overview,
      byCategory,
      siteWise,
      companyPayments: { scope: 'COMPANY', paid: trend[5].paid, trend },
      upcoming: rows.filter((d) =>
        ['PENDING', 'DUE_SOON', 'DUE_TODAY'].includes(d.deadlineStatus),
      ),
      overdue: rows.filter((d) => d.deadlineStatus === 'OVERDUE'),
      reviewRequired: rows.filter((d) => d.state === 'REVIEW_REQUIRED'),
      recentUploads: recent,
      reconciliations: reconciliations.map((r) => ({
        id: r.id,
        documentId: r.documentId,
        siteId: r.document.siteId,
        type: r.document.type,
        state: r.document.state,
        summary: r.summary,
        stale:
          r.payrollRun.status === 'SUPERSEDED' ||
          r.payrollRun.status !==
            (r.summary as { payrollStatus?: string })?.payrollStatus ||
          r.document.files.map((f) => f.id).join(',') !==
            r.sourceFileIds.join(','),
      })),
    };
  }
  async refresh(userId: number, month: string) {
    const today = indiaToday();
    await this.repo.sync(userId, monthDate(month), (inputs) => {
      const { rows } = summarize(inputs, month, today);
      return rows.flatMap((row) =>
        alerts(row).map((kind) => ({
          siteId: row.siteId,
          type: row.type,
          kind,
          statutoryMonth: monthDate(row.statutoryMonth),
          dueDate: new Date(row.dueDate!),
          eventKey: [
            month,
            row.siteId ?? 'company',
            row.type,
            kind,
            row.dueDate,
            row.fileCount,
          ].join('/'),
        })),
      );
    });
    return this.notifications(userId);
  }
  async notifications(userId: number) {
    const [unreadCount, items] = await this.repo.list(userId);
    return { unreadCount, items };
  }
  async mark(userId: number, id?: number) {
    const { count } = await this.repo.mark(userId, id);
    return { marked: count };
  }
}
