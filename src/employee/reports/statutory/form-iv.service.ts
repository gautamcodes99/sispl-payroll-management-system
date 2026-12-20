import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FORM_IV_MONTH_PATTERN, FormIvQueryDto } from './form-iv-query.dto';
import { FormIvRepository } from './form-iv.repository';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
type Snapshot = NonNullable<Awaited<ReturnType<FormIvRepository['getRun']>>>['snapshots'][number];
const amount = (value: Prisma.Decimal) => value.toNumber();

@Injectable()
export class FormIvService {
  constructor(private readonly repository: FormIvRepository) {}

  async getReport(query: FormIvQueryDto) {
    if (!Number.isInteger(query.siteId) || query.siteId < 1) throw new BadRequestException('Select a valid Site.');
    if (!FORM_IV_MONTH_PATTERN.test(query.month)) throw new BadRequestException('Select a valid Month.');
    const month = new Date(query.month + 'T00:00:00Z');
    const site = await this.repository.getSite(query.siteId);
    if (!site) throw new NotFoundException('Site not found.');
    const company = await this.repository.getCompany();
    if (!company) throw new NotFoundException('Company Profile not found.');
    const run = await this.repository.getRun(site.id, month);
    if (!run) throw new NotFoundException('No current finalized Payroll Run found for the selected Site and Month.');

    const monthName = MONTHS[month.getUTCMonth()];
    const lastDay = new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate();
    const wagePeriod = `1 ${monthName} to ${lastDay} ${monthName}`;
    const rows = run.snapshots.map((snapshot, index) => this.mapRow(snapshot,index+1,wagePeriod));
    return { success: true, message: 'Form IV fetched successfully.', data: {
      siteId: site.id, siteName: site.siteName, month: query.month,
      payrollRunId: run.id, version: run.version, status: run.status,
      establishment: [site.siteName, site.city && !site.siteName.toLowerCase().includes(site.city.toLowerCase()) ? site.city : ''].filter(Boolean).join(', '),
      employer: 'Saibaba Industrial Services Pvt. Ltd.', owner: 'Abdulkarim Abdulraheman Nadaf',
      panTan: company.pan ?? '', registration: company.gstin ?? '', rows,
    } };
  }

  private mapRow(s: Snapshot, sno: number, wagePeriod: string) {
    const rateWages = s.monthlyBasic.plus(s.monthlyDa);
    const gender = (s.gender ?? '').trim().toUpperCase();
    return {
      sno, employeeId: s.employeeId, employeeName: s.employeeName,
      sex: gender === 'MALE' || gender === 'M' ? 'M' : gender === 'FEMALE' || gender === 'F' ? 'F' : s.gender ?? '',
      designation: s.designationName, department: s.employee.dept ?? '',
      duration: 'Daily', wagePeriod, daysWorked: amount(s.payableDays), otHours: amount(s.otHours),
      rateBasic: amount(s.monthlyBasic), rateDa: amount(s.monthlyDa), rateWages: amount(rateWages),
      rateAllowances: '', rateHra: amount(rateWages.mul(5).div(100)),
      earnedBasic: amount(s.earnedBasic), earnedDa: amount(s.earnedDa),
      earnedWages: amount(s.earnedBasic.plus(s.earnedDa)), allowances: amount(s.conveyance.plus(s.rab).plus(s.arrears)),
      hra: amount(s.hra), overtime: amount(s.otAmount), attendanceBonus: amount(s.specialAllowanceAmount), gross: amount(s.gross),
      epf: amount(s.pf), esic: amount(s.esic), society: '', incomeTax: '', insurance: '',
      pt: amount(s.ptax), mlwf: amount(s.mlwf), advances: amount(s.advanceRecovery), fine: amount(s.fine),
      damages: amount(s.otherDeduction), canteen: amount(s.canteen), uniform: amount(s.uniformRecovery),
      totalDeductions: amount(s.totalDeductions), others: '', netPayment: amount(s.netSalary),
      paymentDate: s.payment?.paymentDate?.toISOString().slice(0,10) ?? '', bankName: s.bankName ?? '',
      fineNature: '', fineAmount: amount(s.fine), damageNature: '', signature: '',
    };
  }
}
