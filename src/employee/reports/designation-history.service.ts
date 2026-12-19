import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DesignationHistoryQueryDto } from './dto/designation-history-query.dto';
import { DesignationHistoryRepository } from './repository/designation-history.repository';
import { buildDesignationHistory, DesignationHistoryConflict } from './designation-history.rules';

@Injectable()
export class DesignationHistoryService {
  constructor(private readonly repository: DesignationHistoryRepository) {}

  private parsePayrollMonth(value: string, field: string): Date {
    if (!/^(?:19\d{2}|20\d{2}|2100)-(?:0[1-9]|1[0-2])-01$/.test(value)) {
      throw new BadRequestException(`${field} must be a payroll month in YYYY-MM-01 format.`);
    }
    return new Date(`${value}T00:00:00.000Z`);
  }

  async getReport(query: DesignationHistoryQueryDto) {
    const from = this.parsePayrollMonth(query.fromMonth, 'From Month');
    const to = this.parsePayrollMonth(query.toMonth, 'To Month');
    if (from.getTime() > to.getTime()) {
      throw new BadRequestException('From Month cannot be later than To Month.');
    }
    let siteName = 'All Sites';
    if (query.siteId !== undefined) {
      if (!Number.isInteger(query.siteId) || query.siteId < 1) throw new BadRequestException('Invalid Site.');
      const site = await this.repository.findSite(query.siteId);
      if (!site) throw new NotFoundException('Site not found.');
      siteName = site.siteName;
    }
    const toExclusive = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + 1, 1));
    const runs = await this.repository.findCurrentRuns(from, toExclusive);
    try {
      const rows = buildDesignationHistory(runs, query.siteId, query.search);
      return {
        success: true,
        message: 'Designation History fetched successfully.',
        data: {
          reportType: 'DESIGNATION_HISTORY' as const,
          siteId: query.siteId ?? null,
          siteName,
          fromMonth: query.fromMonth,
          toMonth: query.toMonth,
          search: query.search?.trim() ?? '',
          employeeCount: new Set(rows.map(row => row.employeeId)).size,
          rows,
        },
      };
    } catch (error) {
      if (error instanceof DesignationHistoryConflict) throw new ConflictException(error.message);
      throw error;
    }
  }
}
