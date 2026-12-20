import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FORM_XI_MONTH_PATTERN, FormXiQueryDto } from './form-xi-query.dto';
import { FormXiRepository } from './form-xi.repository';

@Injectable()
export class FormXiService {
  constructor(private readonly repository: FormXiRepository) {}
  async getReport(query: FormXiQueryDto) {
    if(!Number.isInteger(query.siteId)||query.siteId<1)throw new BadRequestException('Select a valid Site.');
    if(!FORM_XI_MONTH_PATTERN.test(query.month))throw new BadRequestException('Select a valid Month.');
    const month=new Date(query.month+'T00:00:00Z');
    const site=await this.repository.getSite(query.siteId);
    if(!site)throw new NotFoundException('Site not found.');
    const company=await this.repository.getCompany();
    if(!company)throw new NotFoundException('Company Profile not found.');
    const run=await this.repository.getRun(site.id,month);
    if(!run)throw new NotFoundException('No current finalized Payroll Run found for the selected Site and Month.');
    const totals={
      wages:new Prisma.Decimal(0),employeePf:new Prisma.Decimal(0),employerPfEdli:new Prisma.Decimal(0),
      adminCharges:new Prisma.Decimal(0),totalDues:new Prisma.Decimal(0),
    };
    const rows=run.snapshots.map((snapshot,i)=>{
      const wages=snapshot.wages;
      const employeePf=snapshot.pf;
      const employerPfEdli=wages.mul('0.125');
      const adminCharges=wages.mul('0.005');
      const totalDues=employeePf.plus(employerPfEdli).plus(adminCharges);
      totals.wages=totals.wages.plus(wages);
      totals.employeePf=totals.employeePf.plus(employeePf);
      totals.employerPfEdli=totals.employerPfEdli.plus(employerPfEdli);
      totals.adminCharges=totals.adminCharges.plus(adminCharges);
      totals.totalDues=totals.totalDues.plus(totalDues);
      return {sno:i+1,employeeId:snapshot.employeeId,employeeName:snapshot.employeeName,uan:snapshot.uanNumber??'',
        wages:wages.toNumber(),employeePf:employeePf.toNumber(),employerPfEdli:employerPfEdli.toNumber(),
        adminCharges:adminCharges.toNumber(),totalDues:totalDues.toNumber()};
    });
    return {success:true,message:'Form XI fetched successfully.',data:{
      siteId:site.id,siteName:site.siteName,month:query.month,payrollRunId:run.id,version:run.version,status:run.status,
      contractor:company.companyName,pan:company.pan??'',gstin:company.gstin??'',epfCode:company.pfEstablishmentCode??'',
      principalEmployer:[site.siteName,site.city&&!site.siteName.toLowerCase().includes(site.city.toLowerCase())?site.city:''].filter(Boolean).join(', '),
      declarationDate:new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,7)).toISOString().slice(0,10),
      place:'Pune',rows,totals:{
        wages:totals.wages.toNumber(),employeePf:totals.employeePf.toNumber(),employerPfEdli:totals.employerPfEdli.toNumber(),
        adminCharges:totals.adminCharges.toNumber(),totalDues:totals.totalDues.toNumber(),
      },
    }};
  }
}
