import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { FORM_IX_MONTH_PATTERN, FormIxQueryDto } from './form-ix-query.dto';
import { FormIxRepository } from './form-ix.repository';

@Injectable()
export class FormIxService {
  constructor(private readonly repository: FormIxRepository) {}

  async getReport(query: FormIxQueryDto) {
    if (!Number.isInteger(query.siteId) || query.siteId < 1) throw new BadRequestException('Select a valid Site.');
    if (!FORM_IX_MONTH_PATTERN.test(query.month)) throw new BadRequestException('Select a valid Month.');
    const site = await this.repository.getSite(query.siteId);
    if (!site) throw new NotFoundException('Site not found.');
    const company = await this.repository.getCompany();
    if (!company) throw new NotFoundException('Company Profile not found.');
    const run = await this.repository.getRun(site.id, new Date(query.month + 'T00:00:00Z'));
    if (!run) throw new NotFoundException('No current finalized Payroll Run found for the selected Site and Month.');
    return { success: true, message: 'Form IX payroll roster fetched successfully.', data: {
      siteId: site.id, siteName: site.siteName, month: query.month,
      payrollRunId: run.id, version: run.version, status: run.status,
      establishment: [site.siteName, site.city && !site.siteName.toLowerCase().includes(site.city.toLowerCase()) ? site.city : ''].filter(Boolean).join(', '),
      employer: company.companyName, owner: 'Abdulkarim Abdulraheman Nadaf',
      registration: company.gstin ?? '',
      employees: run.snapshots.map(s => ({ employeeId: s.employeeId, employeeName: s.employeeName, designation: s.designationName })),
    } };
  }
}
