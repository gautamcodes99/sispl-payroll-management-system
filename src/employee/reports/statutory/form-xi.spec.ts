import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PayrollRunStatus, Prisma } from '@prisma/client';
import { FormXiRepository } from './form-xi.repository';
import { FormXiService } from './form-xi.service';
import { PrismaService } from '../../../prisma/prisma.service';

describe('Form XI report',()=>{
  const dec=(n:number)=>new Prisma.Decimal(n);
  const snapshots=[
    {employeeId:3600,employeeName:'Employee One',uanNumber:'000123456789',wages:dec(15000),pf:dec(1800)},
    {employeeId:3601,employeeName:'Employee Two',uanNumber:null,wages:dec(8000),pf:dec(0)},
    {employeeId:3602,employeeName:'Employee Three',uanNumber:'123',wages:dec(0),pf:dec(0)},
  ];
  const repository={getSite:jest.fn(),getCompany:jest.fn(),getRun:jest.fn()};
  const service=new FormXiService(repository as unknown as FormXiRepository);
  const query={siteId:1,month:'2026-12-01'};
  beforeEach(()=>{
    jest.resetAllMocks();
    repository.getSite.mockResolvedValue({id:1,siteName:'Bajaj Auto Ltd',city:'Chakan'});
    repository.getCompany.mockResolvedValue({companyName:'Saibaba Industrial Services Pvt. Ltd.',pan:'PAN',gstin:'GST',pfEstablishmentCode:'EPF'});
    repository.getRun.mockResolvedValue({id:1,version:2,status:'FINALIZED',snapshots});
  });
  it('maps the selected snapshot, all workers including zero PF/zero wages, and decimal contributions',async()=>{
    const {data}=await service.getReport(query);
    expect(repository.getRun).toHaveBeenCalledWith(1,new Date('2026-12-01T00:00:00Z'));
    expect(data).toMatchObject({contractor:'Saibaba Industrial Services Pvt. Ltd.',principalEmployer:'Bajaj Auto Ltd, Chakan',pan:'PAN',gstin:'GST',epfCode:'EPF',place:'Pune',declarationDate:'2027-01-07'});
    expect(data.rows).toEqual([
      {sno:1,employeeId:3600,employeeName:'Employee One',uan:'000123456789',wages:15000,employeePf:1800,employerPfEdli:1875,adminCharges:75,totalDues:3750},
      {sno:2,employeeId:3601,employeeName:'Employee Two',uan:'',wages:8000,employeePf:0,employerPfEdli:1000,adminCharges:40,totalDues:1040},
      {sno:3,employeeId:3602,employeeName:'Employee Three',uan:'123',wages:0,employeePf:0,employerPfEdli:0,adminCharges:0,totalDues:0},
    ]);
    expect(data.totals).toEqual({wages:23000,employeePf:1800,employerPfEdli:2875,adminCharges:115,totalDues:4790});
  });
  it('does not round snapshot amounts or contribution calculations',async()=>{
    repository.getRun.mockResolvedValue({snapshots:[{...snapshots[0],wages:new Prisma.Decimal('123.456789'),pf:new Prisma.Decimal('12.3456789')}]});
    const {data}=await service.getReport(query);
    expect(data.rows[0]).toMatchObject({wages:123.456789,employeePf:12.3456789,employerPfEdli:15.432098625,adminCharges:.617283945,totalDues:28.39506147});
  });
  it('uses seventh of following month including leap-year February',async()=>{
    const result=await service.getReport({...query,month:'2028-02-01'});
    expect(result.data.declarationDate).toBe('2028-03-07');
  });
  it('handles missing optional company fields and empty snapshots',async()=>{
    repository.getCompany.mockResolvedValue({companyName:'SISPL',pan:null,gstin:null,pfEstablishmentCode:null});
    repository.getRun.mockResolvedValue({snapshots:[]});
    const {data}=await service.getReport(query);
    expect(data).toMatchObject({pan:'',gstin:'',epfCode:'',rows:[],totals:{wages:0,employeePf:0,employerPfEdli:0,adminCharges:0,totalDues:0}});
  });
  it.each(['2026-13-01','2026-12-02','2026-12',''])('rejects invalid month %s',async(month)=>{
    await expect(service.getReport({...query,month})).rejects.toThrow(BadRequestException);
    expect(repository.getRun).not.toHaveBeenCalled();
  });
  it('rejects invalid Site ID',async()=>{
    await expect(service.getReport({...query,siteId:0})).rejects.toThrow(BadRequestException);
  });
  it('rejects missing Site, Company Profile and current Payroll Run',async()=>{
    repository.getSite.mockResolvedValueOnce(null);
    await expect(service.getReport(query)).rejects.toThrow(NotFoundException);
    repository.getCompany.mockResolvedValueOnce(null);
    await expect(service.getReport(query)).rejects.toThrow(NotFoundException);
    repository.getRun.mockResolvedValueOnce(null);
    await expect(service.getReport(query)).rejects.toThrow(NotFoundException);
  });
  it('selects the latest current payroll run without filtering PF, wages or employee status',async()=>{
    const findFirst=jest.fn().mockResolvedValue(null);
    const repo=new FormXiRepository({payrollRun:{findFirst}} as unknown as PrismaService);
    const month=new Date('2026-12-01T00:00:00Z');
    await repo.getRun(1,month);
    expect(findFirst).toHaveBeenCalledWith({
      where:{siteId:1,salaryMonth:month,status:{in:[PayrollRunStatus.FINALIZED,PayrollRunStatus.UNLOCKED]}},
      orderBy:[{version:'desc'},{id:'desc'}],
      select:{id:true,version:true,status:true,snapshots:{orderBy:{employeeId:'asc'},select:{employeeId:true,employeeName:true,uanNumber:true,wages:true,pf:true}}},
    });
  });
});
