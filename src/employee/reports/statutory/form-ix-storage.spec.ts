import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { FormIxStorageService } from './form-ix-storage.service';
import { FormIxStorageRepository } from './form-ix-storage.repository';
import { FormIxService } from './form-ix.service';

describe('Form IX saved timesheets',()=>{
  const repo={list:jest.fn(),save:jest.fn(),report:jest.fn(),original:jest.fn()};
  const payroll={getReport:jest.fn()};
  const service=new FormIxStorageService(repo as unknown as FormIxStorageRepository,payroll as unknown as FormIxService);
  const query={siteId:1,month:'2026-11-01'};
  const bytes=Buffer.from('Emp ID\tShift\tDate\n3600\tA Shift\t01-11-2026');
  const file={originalname:'LabourDetails.xls',size:bytes.length,buffer:bytes};
  const record={employeeId:3600,day:1,shift:'1st',status:'P',inTime:'8:05 AM',outTime:'5:01 PM',manMinutes:535,otMinutes:225};
  const input={payrollRunId:7,expectedVersion:0,records:[record]};
  beforeEach(()=>{
    jest.resetAllMocks();
    payroll.getReport.mockResolvedValue({data:{siteId:1,siteName:'Site',month:query.month,payrollRunId:7,version:2,status:'FINALIZED',
      establishment:'Site',employer:'Company',owner:'Owner',registration:'GST',employees:[{employeeId:3600,employeeName:'PAYROLL NAME',designation:'Skilled'}]}});
    repo.save.mockResolvedValue({id:1,version:1});
  });
  it('stores original and server-validated payroll employee data',async()=>{
    await expect(service.save(query,JSON.stringify(input),file,5)).resolves.toEqual({id:1,version:1});
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({siteId:1,uploadedById:5,employeeCount:1,recordCount:1,payrollRunId:7,originalBytes:bytes,sha256:expect.stringMatching(/^[0-9a-f]{64}$/)}),
      [expect.objectContaining({employeeId:3600,employeeName:'PAYROLL NAME',designation:'Skilled',date:new Date('2026-11-01T00:00:00Z'),otMinutes:225})],0);
  });
  it('passes expected version for atomic replacement',async()=>{
    await service.save(query,JSON.stringify({...input,expectedVersion:3}),file,5);
    expect(repo.save.mock.calls[0][2]).toBe(3);
  });
  it.each([
    {records:[record,record]},
    {records:[{...record,employeeId:9999}]},
    {records:[{...record,day:31}]},
    {records:[{...record,inTime:'99:00'}]},
    {records:[{...record,status:'UNKNOWN'}]},
    {records:[{...record,otMinutes:-1}]},
    {records:[{...record,employeeName:'ATTACKER'}]},
    {records:[]},
  ])('rejects invalid data without writing: %j',async(patch)=>{
    await expect(service.save(query,JSON.stringify({...input,...patch}),file,5)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });
  it('rejects outdated payroll roster',async()=>{
    await expect(service.save(query,JSON.stringify({...input,payrollRunId:1}),file,5)).rejects.toBeInstanceOf(ConflictException);
    expect(repo.save).not.toHaveBeenCalled();
  });
  it('does not save an invalid original',async()=>{
    await expect(service.save(query,JSON.stringify(input),undefined,5)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });
  it('uses stored names, shifts and minutes without refetching payroll',async()=>{
    repo.report.mockResolvedValue({siteId:1,siteName:'Site',establishment:'Site',employer:'Company',owner:'Owner',registration:'GST',payrollRunId:7,payrollVersion:2,payrollStatus:'FINALIZED',
      records:[{...record,date:new Date('2026-11-01T00:00:00Z'),employeeName:'PAYROLL NAME',designation:'Skilled'},
        {...record,date:new Date('2026-11-02T00:00:00Z'),employeeName:'PAYROLL NAME',designation:'Skilled',shift:'2nd',status:'HD',otMinutes:150}]});
    const report=await service.report(query,1);
    expect(report.rows[0]).toMatchObject({employeeName:'PAYROLL NAME',shift:'1st & 2nd',totalDays:1.5,totalOtMinutes:375});
    expect(report.dayCount).toBe(30);expect(payroll.getReport).not.toHaveBeenCalled();
    expect(repo.report).toHaveBeenCalledWith(1,new Date('2026-11-01T00:00:00Z'),1);
  });
  it('rejects a version outside selected scope',async()=>{
    repo.report.mockResolvedValue(null);repo.original.mockResolvedValue(null);
    await expect(service.report(query,99)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.original(query,99)).rejects.toBeInstanceOf(NotFoundException);
  });
});
