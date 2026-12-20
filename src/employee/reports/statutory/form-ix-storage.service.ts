import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { createHash } from 'node:crypto';
import { FORM_IX_MONTH_PATTERN, FormIxQueryDto } from './form-ix-query.dto';
import { IxOriginalFile, IxSavePayloadDto, IX_FILE_LIMIT, IX_SHIFTS } from './form-ix-storage.dto';
import { FormIxStorageRepository } from './form-ix-storage.repository';
import { FormIxService } from './form-ix.service';

function dateFor(query:FormIxQueryDto) {
  if(!Number.isInteger(query.siteId)||query.siteId<1||query.siteId>2147483647||!FORM_IX_MONTH_PATTERN.test(query.month))
    throw new BadRequestException('Select a valid Site and Month.');
  return new Date(query.month+'T00:00:00Z');
}
function validTime(s:string) {
  if(!s)return true;
  const m=/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i.exec(s);
  return !!m&&Number(m[2])<60&&Number(m[3]??0)<60&&(m[4]?Number(m[1])>=1&&Number(m[1])<=12:Number(m[1])<=23);
}
function originalFile(file:IxOriginalFile|undefined) {
  if(!file||!Buffer.isBuffer(file.buffer)||!file.size||file.size!==file.buffer.length||file.size>IX_FILE_LIMIT)
    throw new BadRequestException('Upload a timesheet up to 10 MB.');
  const name=file.originalname.replace(/[\\/\x00-\x1f\x7f]/g,'_').trim();
  if(!name||name.length>255||!/\.(xls|xlsx)$/i.test(name))throw new BadRequestException('Invalid XLS/XLSX filename.');
  const bytes=file.buffer;
  const isZip=bytes[0]===0x50&&bytes[1]===0x4b&&bytes[2]===3&&bytes[3]===4;
  const isOle=bytes.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex'));
  const text=bytes.subarray(0,2048).toString('utf8');
  const isTsv=text.includes('\t')&&/emp\s*id/i.test(text.split(/\r?\n/)[0]);
  if(!(isZip||isOle||isTsv))throw new BadRequestException('Unsupported timesheet contents.');
  return {name,bytes};
}
@Injectable()
export class FormIxStorageService {
  constructor(private readonly repository:FormIxStorageRepository,private readonly formIx:FormIxService) {}
  list(query:FormIxQueryDto) {return this.repository.list(query.siteId,dateFor(query));}
  async save(query:FormIxQueryDto,raw:string,file:IxOriginalFile|undefined,userId:number) {
    const month=dateFor(query);
    const original=originalFile(file);
    if(typeof raw!=='string'||raw.length>16*1024*1024)throw new BadRequestException('Invalid timesheet data.');
    let parsed:unknown;
    try{parsed=JSON.parse(raw);}catch{throw new BadRequestException('Invalid timesheet data.');}
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new BadRequestException('Invalid timesheet data.');
    const input=plainToInstance(IxSavePayloadDto,parsed);
    const errors=validateSync(input,{whitelist:true,forbidNonWhitelisted:true,forbidUnknownValues:true});
    if(errors.length)throw new BadRequestException('Invalid timesheet record fields.');
    const {data:roster}=await this.formIx.getReport(query);
    if(roster.payrollRunId!==input.payrollRunId)throw new ConflictException('Payroll version changed. Select the timesheet again.');
    const employees=new Map(roster.employees.map(e=>[e.employeeId,e]));
    if(employees.size!==roster.employees.length)throw new ConflictException('Duplicate employee in payroll roster.');
    const dayCount=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate();
    const seen=new Set<string>();const used=new Set<number>();
    const rows=input.records.map((record,i)=>{
      const employee=employees.get(record.employeeId);
      if(!employee)throw new BadRequestException('Record '+(i+1)+': Employee ID '+record.employeeId+' is not in selected Site/month payroll.');
      if(record.day>dayCount||!validTime(record.inTime)||!validTime(record.outTime))throw new BadRequestException('Record '+(i+1)+': invalid date or time.');
      const key=record.employeeId+':'+record.day;
      if(seen.has(key))throw new BadRequestException('Duplicate employee/date: '+key);
      seen.add(key);used.add(record.employeeId);
      const date=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth(),record.day));
      return {...employee,date,shift:record.shift,status:record.status,inTime:record.inTime,outTime:record.outTime,manMinutes:record.manMinutes,otMinutes:record.otMinutes};
    });
    return this.repository.save({
      siteId:query.siteId,month,uploadedById:userId,originalName:original.name,originalBytes:original.bytes,
      sha256:createHash('sha256').update(original.bytes).digest('hex'),
      employeeCount:used.size,recordCount:rows.length,payrollRunId:roster.payrollRunId,payrollVersion:roster.version,
      payrollStatus:roster.status,siteName:roster.siteName,establishment:roster.establishment,employer:roster.employer,owner:roster.owner,registration:roster.registration,
    },rows,input.expectedVersion);
  }
  async report(query:FormIxQueryDto,id:number) {
    const month=dateFor(query);
    const saved=await this.repository.report(query.siteId,month,id);
    if(!saved)throw new NotFoundException('Timesheet version not found for the selected Site and Month.');
    type Day={day:number;inTime:string;outTime:string;manMinutes:number|null;otMinutes:number;status:string;shift:string};
    type Row={employeeId:number;employeeName:string;designation:string;days:Record<number,Day>;totalDays:number;totalOtMinutes:number};
    const grouped=new Map<number,{row:Row;shifts:Set<string>}>();
    for(const record of saved.records){
      let group=grouped.get(record.employeeId);
      if(!group){group={row:{employeeId:record.employeeId,employeeName:record.employeeName,designation:record.designation,days:{},totalDays:0,totalOtMinutes:0},shifts:new Set()};grouped.set(record.employeeId,group);}
      const day=record.date.getUTCDate();
      group.row.days[day]={day,inTime:record.inTime,outTime:record.outTime,manMinutes:record.manMinutes,otMinutes:record.otMinutes,status:record.status,shift:record.shift};
      group.row.totalDays+=record.status==='P'?1:record.status==='HD'?0.5:0;
      group.row.totalOtMinutes+=record.otMinutes;
      if(record.shift&&(record.status==='P'||record.status==='HD'))group.shifts.add(record.shift);
    }
    const rows=[...grouped.values()].map((g,i)=>({...g.row,sno:i+1,shift:IX_SHIFTS.filter(s=>g.shifts.has(s)).join(' & ')}));
    return {siteId:saved.siteId,siteName:saved.siteName,month:query.month,payrollRunId:saved.payrollRunId,version:saved.payrollVersion,status:saved.payrollStatus,
      establishment:saved.establishment,employer:saved.employer,owner:saved.owner,registration:saved.registration,
      dayCount:new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate(),rows};
  }
  async original(query:FormIxQueryDto,id:number) {
    const saved=await this.repository.original(query.siteId,dateFor(query),id);
    if(!saved)throw new NotFoundException('Timesheet version not found.');
    return saved;
  }
}
