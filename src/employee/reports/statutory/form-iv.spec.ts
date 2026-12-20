import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PayrollRunStatus, Prisma } from '@prisma/client';
import { FormIvService } from './form-iv.service';
import { FormIvRepository } from './form-iv.repository';
import { PrismaService } from '../../../prisma/prisma.service';

describe('Form IV report',()=>{
  const d=(n:number)=>new Prisma.Decimal(n);
  const snapshot={
    employeeId:3600, employeeName:'Gautam Kumar', gender:'MALE', designationName:'Historical Skilled',
    employee:{dept:'Assembly'}, payableDays:d(22.5), otHours:d(5), monthlyBasic:d(15000), monthlyDa:d(3000),
    earnedBasic:d(13000), earnedDa:d(2600), conveyance:d(100), rab:d(200), arrears:d(300),
    hra:d(780), otAmount:d(500), specialAllowanceAmount:d(200), gross:d(17680),
    pf:d(1800), esic:d(100), ptax:d(200), mlwf:d(25), advanceRecovery:d(100),
    fine:d(20), otherDeduction:d(30), canteen:d(40), uniformRecovery:d(50), transport:d(75),
    totalDeductions:d(2440), netSalary:d(15240), bankName:'Historical Bank',
    payment:{paymentDate:new Date('2027-01-07T00:00:00Z')},
  };
  const repository={getSite:jest.fn(),getCompany:jest.fn(),getRun:jest.fn()};
  const service=new FormIvService(repository as unknown as FormIvRepository);
  const query={siteId:1,month:'2026-12-01'};
  beforeEach(()=>{
    jest.resetAllMocks();
    repository.getSite.mockResolvedValue({id:1,siteName:'Bajaj Auto Ltd',city:'Chakan'});
    repository.getCompany.mockResolvedValue({pan:'PAN',gstin:'GST'});
    repository.getRun.mockResolvedValue({id:2,version:1,status:'FINALIZED',snapshots:[snapshot]});
  });
  it('maps all 44 columns from the approved sources and does not double count special allowance',async()=>{
    const {data}=await service.getReport(query);
    expect(repository.getRun).toHaveBeenCalledWith(1,new Date('2026-12-01T00:00:00Z'));
    expect(data).toMatchObject({establishment:'Bajaj Auto Ltd, Chakan',panTan:'PAN',registration:'GST'});
    expect(data.rows[0]).toEqual({
      sno:1,employeeId:3600,employeeName:'Gautam Kumar',sex:'M',designation:'Historical Skilled',department:'Assembly',
      duration:'Daily',wagePeriod:'1 Dec to 31 Dec',daysWorked:22.5,otHours:5,
      rateBasic:15000,rateDa:3000,rateWages:18000,rateAllowances:'',rateHra:900,
      earnedBasic:13000,earnedDa:2600,earnedWages:15600,allowances:600,hra:780,overtime:500,
      attendanceBonus:200,gross:17680,epf:1800,esic:100,society:'',incomeTax:'',insurance:'',
      pt:200,mlwf:25,advances:100,fine:20,damages:30,canteen:40,uniform:50,totalDeductions:2440,
      others:'',netPayment:15240,paymentDate:'2027-01-07',bankName:'Historical Bank',
      fineNature:'',fineAmount:20,damageNature:'',signature:'',
    });
  });
  it('handles February in a leap year and missing optional fields',async()=>{
    repository.getRun.mockResolvedValue({snapshots:[{...snapshot,gender:'FEMALE',employee:{dept:null},bankName:null,payment:null}]});
    const {data}=await service.getReport({...query,month:'2028-02-01'});
    expect(data.rows[0]).toMatchObject({sex:'F',wagePeriod:'1 Feb to 29 Feb',department:'',bankName:'',paymentDate:''});
  });
  it('returns no extra rows for an empty current payroll run',async()=>{
    repository.getRun.mockResolvedValue({snapshots:[]});
    expect((await service.getReport(query)).data.rows).toEqual([]);
  });
  it.each(['2026-13-01','2026-12-15','2026-12',''])('rejects invalid month %s',async(month)=>{
    await expect(service.getReport({...query,month})).rejects.toThrow(BadRequestException);
    expect(repository.getRun).not.toHaveBeenCalled();
  });
  it('rejects invalid Site',async()=>{
    await expect(service.getReport({...query,siteId:0})).rejects.toThrow(BadRequestException);
  });
  it('rejects missing Site, Company Profile or current run',async()=>{
    repository.getSite.mockResolvedValueOnce(null);
    await expect(service.getReport(query)).rejects.toThrow(NotFoundException);
    repository.getCompany.mockResolvedValueOnce(null);
    await expect(service.getReport(query)).rejects.toThrow(NotFoundException);
    repository.getRun.mockResolvedValueOnce(null);
    await expect(service.getReport(query)).rejects.toThrow(NotFoundException);
  });
  it('queries only the selected Site/month and latest reportable run, matching Payroll Reports eligibility',async()=>{
    const findFirst=jest.fn().mockResolvedValue(null);
    const repo=new FormIvRepository({payrollRun:{findFirst}} as unknown as PrismaService);
    const month=new Date('2026-12-01T00:00:00Z');
    await repo.getRun(1,month);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where:{siteId:1,salaryMonth:month,status:{in:[PayrollRunStatus.FINALIZED,PayrollRunStatus.UNLOCKED]}},
      orderBy:[{version:'desc'},{id:'desc'}],
      select:expect.objectContaining({snapshots:expect.objectContaining({
        where:{OR:[{payableDays:{gt:0}},{otHours:{gt:0}}]},orderBy:{employeeId:'asc'},
      })}),
    }));
  });
});
