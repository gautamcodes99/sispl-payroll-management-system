import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { FormIService } from './form-i.service';
import { FormIRepository } from './form-i.repository';
import { PrismaService } from '../../../prisma/prisma.service';
import { formICategory, splitFormIName, selectFormIEmployees, type FormIRun, type FormIPaySnapshot } from './form-i.rules';
const snap=(id:number,designationId=1,designationName='Unskilled',siteId:number|null=1):FormIPaySnapshot=>({
  employeeId:id,designationId,designationName,siteId,monthlyBasic:12000,monthlyDa:4000,hraPercentage:5,
});
const run=(month:string,snapshots:FormIPaySnapshot[],extra:Partial<FormIRun>={}):FormIRun=>({
  id:Number(month.replace('-','')),siteId:1,salaryMonth:new Date(month+'-01T00:00:00Z'),version:1,status:'FINALIZED',snapshots,...extra,
});
describe('Form I mapping',()=>{
  it('splits canonical Full Name only for the form',()=>{
    expect(splitFormIName('  Gautam Ramesh Kumar ')).toEqual({name:'Gautam',surname:'Ramesh Kumar'});
  });
  it.each([['Unskilled','US'],['Semi Skilled','SS'],['Skilled','S'],['Supervisor','Supervisor'],['Manager','Manager'],['Unknown','']])('maps %s to %s',(name,category)=>{
    expect(formICategory(name)).toBe(category);
  });
  it('selects one employee from selected site/period and uses earlier historical snapshots for promotion',()=>{
    const rows=selectFormIEmployees([
      run('2026-01',[snap(1)]),run('2026-11',[snap(1,2,'Semi Skilled')]),run('2026-12',[snap(1,3,'Skilled'),snap(2)]),
      run('2026-12',[snap(3)],{siteId:2,id:100}),
    ],1,'2026-11-01','2026-12-01');
    expect(rows.map(r=>r.latest.employeeId)).toEqual([1,2]);
    expect(rows[0].latest.month).toBe('2026-12-01');
    expect(rows[0].promotion).toBe('1. Semi Skilled Nov-26\n2. Skilled Dec-26');
    expect(rows[1].promotion).toBe('');
  });
  it('clears promotion on downgrade',()=>{
    const rows=selectFormIEmployees([run('2026-01',[snap(1)]),run('2026-02',[snap(1,3,'Skilled')]),run('2026-03',[snap(1,2,'Semi Skilled')])],1,'2026-01-01','2026-03-01');
    expect(rows[0].promotion).toBe('');
  });
  it('does not reintroduce superseded or unlocked payroll',()=>{
    const rows=selectFormIEmployees([run('2026-01',[snap(1)],{status:'SUPERSEDED'}),run('2026-02',[snap(1)],{status:'UNLOCKED'})],1,'2026-01-01','2026-02-01');
    expect(rows).toEqual([]);
  });
});
describe('Form I report service',()=>{
  const employee={id:3600,fullName:'Gautam Ramesh Kumar',gender:'MALE',maritalStatus:'MARRIED',wifeName:'Wife',fatherName:'Father',
    designationId:4,designation:{designationName:'Supervisor'},educationLevel:'ITI',accountNumber:'00123',photo:null};
  const repo={getSite:jest.fn(),getCompany:jest.fn(),getRuns:jest.fn(),getEmployees:jest.fn(),getNewJoiners:jest.fn(),getActiveWages:jest.fn()};
  const service=new FormIService(repo as unknown as FormIRepository);
  const query={siteId:1,fromMonth:'2026-01-01',toMonth:'2026-12-01'};
  beforeEach(()=>{
    repo.getSite.mockReset().mockResolvedValue({id:1,siteName:'Chakan'});
    repo.getCompany.mockReset().mockResolvedValue({pan:'PAN',tan:'TAN',gstin:'GST'});
    repo.getRuns.mockReset().mockResolvedValue([run('2026-12',[snap(3600,3,'Skilled')])]);
    repo.getEmployees.mockReset().mockResolvedValue([employee]);
    repo.getNewJoiners.mockReset().mockResolvedValue([employee]);
    repo.getActiveWages.mockReset().mockResolvedValue([{designationId:4,basic:15000,da:3000,hraPercentage:5}]);
  });
  it('maps current personal information, active Wage Master full monthly pay, IDs and fixed report values',async()=>{
    const result=await service.getReport(query);
    expect(result.data.panTan).toBe('PAN / TAN');
    expect(result.data.registration).toBe('GST');
    expect(result.data.rows[0]).toMatchObject({employeeId:3600,name:'Gautam',surname:'Ramesh Kumar',relationshipName:'Wife',educationLevel:'ITI',designation:'Supervisor',category:'Supervisor',pay:18900,posting:'Chakan',employmentType:'T',pension:'EPS',serviceBookNo:3600,accountNumber:'00123',signature:'',remark:''});
    expect(repo.getActiveWages).toHaveBeenCalledWith([4]);
    expect(repo.getRuns).toHaveBeenCalledWith(new Date('2027-01-01T00:00:00Z'));
  });
  it('rejects reversed range or absent Site',async()=>{
    await expect(service.getReport({...query,fromMonth:'2027-01-01'})).rejects.toThrow(BadRequestException);
    repo.getSite.mockResolvedValue(null);
    await expect(service.getReport(query)).rejects.toThrow(NotFoundException);
    expect(repo.getRuns).not.toHaveBeenCalled();
  });
  it('does not fetch employee data if no payroll matches',async()=>{
    repo.getRuns.mockResolvedValue([]);
    expect((await service.getReport(query)).data.rows).toEqual([]);
    expect(repo.getEmployees).not.toHaveBeenCalled();
    expect(repo.getActiveWages).not.toHaveBeenCalled();
  });
  it('does not silently substitute a missing employee',async()=>{
    repo.getEmployees.mockResolvedValue([]);
    await expect(service.getReport(query)).rejects.toThrow(ConflictException);
  });
  it('new joiners use Site and joining range, without requiring payroll',async()=>{
    const result=await service.getReport({...query,employeeType:'NEW_JOINED'});
    expect(repo.getNewJoiners).toHaveBeenCalledWith(1,new Date('2026-01-01T00:00:00Z'),new Date('2027-01-01T00:00:00Z'));
    expect(repo.getRuns).not.toHaveBeenCalled();
    expect(result.data.employeeType).toBe('NEW_JOINED');
    expect(result.data.rows[0]).toMatchObject({pay:18900,promotion:''});
  });
  it('new joiners without matching attendance are excluded by repository',async()=>{
    repo.getNewJoiners.mockResolvedValue([]);
    expect((await service.getReport({...query,employeeType:'NEW_JOINED'})).data.rows).toEqual([]);
    expect(repo.getActiveWages).not.toHaveBeenCalled();
  });
  it('refuses missing or duplicate active Wage Master instead of using snapshot pay',async()=>{
    repo.getActiveWages.mockResolvedValue([]);
    await expect(service.getReport(query)).rejects.toThrow(ConflictException);
    repo.getActiveWages.mockResolvedValue([{designationId:4,basic:1,da:1,hraPercentage:5},{designationId:4,basic:2,da:2,hraPercentage:5}]);
    await expect(service.getReport({...query,employeeType:'NEW_JOINED'})).rejects.toThrow(ConflictException);
  });
});

describe('Form I repository filters', () => {
  it('requires joining and Attendance in the selected months and selected Site', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const repository = new FormIRepository({ employee: { findMany } } as unknown as PrismaService);
    const from = new Date('2026-12-01T00:00:00Z');
    const to = new Date('2027-01-01T00:00:00Z');
    await repository.getNewJoiners(2, from, to);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        joiningDate: { gte: from, lt: to },
        attendances: { some: {
          attendanceDate: { gte: from, lt: to },
          department: { workType: { siteId: 2 } },
        } },
      },
    }));
  });
  it('requests only ACTIVE Wage Masters for the current designations', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const repository = new FormIRepository({ wageMaster: { findMany } } as unknown as PrismaService);
    await repository.getActiveWages([2, 4]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { designationId: { in: [2, 4] }, status: 'ACTIVE' },
    }));
  });
});
