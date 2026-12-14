import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ComplianceReportsService } from '../../payroll/reports/compliance/compliance-reports.service';
import { moneyFields, sixMonths } from './payroll-dashboard.helpers';
import { PayrollDashboardRepository } from './payroll-dashboard.repository';
import { PayrollDashboardService } from './payroll-dashboard.service';
const month = '2026-11';
const date = new Date(`${month}-01T00:00:00.000Z`);
function fixture() {
  const records = {
    sites: [{ id:1, siteName:'One', status:'ACTIVE' }, { id:2, siteName:'Two', status:'ACTIVE' }], designation: { id:1 },
    selected: sixMonths(month).map(d=>({ month:d.toISOString().slice(0,7), runs: d.getTime()===date.getTime() ? [{id:10,siteId:1 as number|null,version:1,status:'FINALIZED',salaryMonth:date}] : [] })),
    snapshots: [{ ...Object.fromEntries(moneyFields.map(field=>[field,10])), payrollRunId:10, employeeId:7, designationId:1, payment:null }],
  };
  const repository = { records:jest.fn().mockResolvedValue(records) };
  const report = { payrollRunId:10, payrollRunStatus:'FINALIZED' };
  const compliance = {
    getPfAnnexure:jest.fn().mockResolvedValue({ report, employees:[{employeeId:7,pfEmployer:12,edliAdminCharges:1},{employeeId:8,pfEmployer:999,edliAdminCharges:999}] }),
    getEsicAnnexure:jest.fn().mockResolvedValue({ report, employees:[{employeeId:7,esicEmployer:3.25},{employeeId:8,esicEmployer:999}] }),
  };
  const service = new PayrollDashboardService(repository as unknown as PayrollDashboardRepository,compliance as unknown as ComplianceReportsService);
  return { records,repository,compliance,service };
}
describe('Payroll Dashboard service',()=>{
  it('uses existing report output for selected employees and labels the partial month',async()=>{
    const {service,compliance}=fixture();
    const {data}=await service.get({month,designationId:1});
    expect(data.coverage).toBe('PARTIAL_FINALIZED');
    expect(data.totals?.gross).toBe(10);
    expect(data.employer).toMatchObject({employerPf:12,employerEsic:3.25,edliAdminCharges:1,employerMlwf:null,availableSubtotal:16.25});
    expect(compliance.getPfAnnexure).toHaveBeenCalledWith(1,date);
    expect(data.trend[0].gross).toBeNull();
    expect(data.sites[1].totals).toBeNull();
  });
  it('does not query reports or expose company amounts for unlocked runs',async()=>{
    const {records,service,compliance}=fixture();
    records.selected[5].runs.push({id:11,siteId:2,version:1,status:'UNLOCKED',salaryMonth:date});
    const {data}=await service.get({month});
    expect(data.coverage).toBe('UNLOCKED'); expect(data.totals).toBeNull();
    expect(data.sites[0].totals?.gross).toBe(10); expect(data.sites[1].totals).toBeNull();
    expect(compliance.getPfAnnexure).not.toHaveBeenCalled();
  });
  it('does not fabricate employer contributions for legacy payroll',async()=>{
    const {records,service,compliance}=fixture();
    records.selected[5].runs[0].siteId=null;
    const {data}=await service.get({month});
    expect(data.coverage).toBe('LEGACY'); expect(data.employer.availableSubtotal).toBeNull();
    expect(compliance.getPfAnnexure).not.toHaveBeenCalled();
  });
  it('rejects report totals from a changed run',async()=>{
    const {service,compliance}=fixture();
    compliance.getPfAnnexure.mockResolvedValue({report:{payrollRunId:99,payrollRunStatus:'FINALIZED'},employees:[]});
    expect((await service.get({month})).data.employer.availableSubtotal).toBeNull();
  });
  it('rejects invalid month and missing site',async()=>{
    const {service,repository}=fixture();
    await expect(service.get({month:'2026-13'})).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.records).not.toHaveBeenCalled();
    await expect(service.get({month,siteId:999})).rejects.toBeInstanceOf(NotFoundException);
  });
});
