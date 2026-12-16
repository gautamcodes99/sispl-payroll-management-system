import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  ComplianceDocumentType,
  ComplianceRequirement,
} from '@prisma/client';
import { ComplianceRepository } from './compliance.repository';
import { documentTypes, siteTypes } from './compliance.dto';
import type {
  ChecklistDto,
  DeadlinesDto,
  MonthlyDto,
  ScopeDto,
  SettingsDto,
} from './compliance.dto';
import {
  defaults,
  monthDate,
  iso,
  indiaToday,
  schedule,
  shiftMonth,
  timing,
} from './compliance.rules';

@Injectable()
export class ComplianceService {
  constructor(private readonly repo: ComplianceRepository) {}
  private async site(id: number) {
    if (!Number.isInteger(id) || id < 1 || id > 2147483647)
      throw new BadRequestException('Invalid site ID.');
    const site = await this.repo.site(id);
    if (!site) throw new NotFoundException('Site not found.');
    return site;
  }
  private async save<T>(work: () => Promise<T>) {
    try {
      return await work();
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      )
        throw new ConflictException(
          'An entry already exists for this effective month.',
        );
      throw e;
    }
  }
  async settings(month: string) {
    const row = await this.repo.settings(monthDate(month));
    return {
      month,
      effectiveFrom: row ? iso(row.effectiveFrom).slice(0, 7) : null,
      deadlines: row?.value ?? defaults,
    };
  }
  async saveSettings(dto: SettingsDto, userId: number) {
    await this.save(() =>
      this.repo.saveSettings(monthDate(dto.month), userId, dto.deadlines),
    );
    return this.settings(dto.month);
  }
  async checklist(id: number, month: string) {
    const site = await this.site(id);
    const items = await this.repo.checklist(id, monthDate(month));
    return { site, month, items, documentTypes };
  }
  async saveChecklist(id: number, dto: ChecklistDto, userId: number) {
    await this.site(id);
    const codes = dto.items.map((i) => i.itemCode);
    if (new Set(codes).size !== codes.length)
      throw new BadRequestException('Duplicate checklist item.');
    if (
      codes.some(
        (c) =>
          !c.startsWith('REPORT:') &&
          !documentTypes.includes(c as ComplianceDocumentType),
      )
    )
      throw new BadRequestException('Unknown document type.');
    await this.save(() =>
      this.repo.saveChecklist(id, monthDate(dto.month), userId, dto.items),
    );
    return this.checklist(id, dto.month);
  }
  async monthly(query: MonthlyDto) {
    const { month, siteId } = query;
    const [setting, sites, items, docs] = await this.repo.readMonth(
      monthDate(month),
      siteId,
    );
    if (siteId !== undefined && !sites.length)
      throw new NotFoundException('Site not found.');
    const rules = setting
      ? (setting.value as unknown as DeadlinesDto)
      : defaults;
    const today = indiaToday();
    const key = (id: number | null, type: string) => String(id) + '/' + type;
    const requirements = new Map(
      items.map((i) => [key(i.siteId, i.itemCode), i.requirement]),
    );
    const documents = new Map(docs.map((d) => [key(d.siteId, d.type), d]));
    function row(
      type: ComplianceDocumentType,
      id: number | null,
      requirement: ComplianceRequirement | null,
    ) {
      const doc = documents.get(key(id, type));
      const plan = schedule(type, month, rules);
      const inactive =
        !plan.dueDate ||
        requirement === 'EXCLUDED' ||
        doc?.state === 'NOT_APPLICABLE';
      const dueDate = inactive
        ? null
        : doc?.dueDate
          ? iso(doc.dueDate)
          : plan.dueDate;
      const state = inactive ? 'NOT_APPLICABLE' : (doc?.state ?? 'PENDING');
      const deadlineStatus = timing(state, dueDate, today, rules.reminderDays);
      return {
        id: doc?.id ?? null,
        type,
        siteId: id,
        category: plan.category,
        requirement,
        statutoryMonth: doc
          ? iso(doc.statutoryMonth).slice(0, 7)
          : plan.statutoryMonth,
        dueDate,
        state,
        deadlineStatus,
        status: state === 'REVIEW_REQUIRED' ? state : deadlineStatus,
        fileCount: doc?._count.files ?? 0,
      };
    }
    const visible = (r: ReturnType<typeof row>) =>
      (!query.category || query.category === r.category) &&
      (!query.status ||
        query.status === r.status ||
        query.status === r.deadlineStatus);
    const company = documentTypes
      .filter((t) => !siteTypes.includes(t))
      .map((t) =>
        row(
          t,
          null,
          siteId ? (requirements.get(key(siteId, t)) ?? null) : null,
        ),
      )
      .filter(visible);
    const siteWise = sites.map((site) => ({
      site,
      documents: siteTypes
        .map((t) => row(t, site.id, requirements.get(key(site.id, t)) ?? null))
        .filter(visible),
    }));
    return { salaryMonth: month, asOf: today, company, siteWise };
  }
  async calendar(q: ScopeDto) {
    const month = shiftMonth(q.month, -1);
    const data = await this.monthly({ month, siteId: q.siteId });
    const events = [
      ...data.company,
      ...data.siteWise.flatMap((s) => s.documents),
    ]
      .filter(
        (d) =>
          d.dueDate?.slice(0, 7) === q.month && d.requirement !== 'OPTIONAL',
      )
      .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
    return {
      calendarMonth: q.month,
      salaryMonth: month,
      events,
      sites: data.siteWise.map((s) => s.site),
    };
  }
}
