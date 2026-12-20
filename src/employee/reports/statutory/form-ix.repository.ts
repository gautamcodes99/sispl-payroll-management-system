import { Injectable } from '@nestjs/common';
import { PayrollRunStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class FormIxRepository {
  constructor(private readonly prisma: PrismaService) {}
  getSite(id: number) {
    return this.prisma.site.findUnique({where:{id},select:{id:true,siteName:true,city:true}});
  }
  getCompany() {
    return this.prisma.companyProfile.findUnique({
      where:{id:1},select:{companyName:true,gstin:true},
    });
  }
  // Read-only roster from the current selected Site/month payroll run.
  getRun(siteId: number, salaryMonth: Date) {
    return this.prisma.payrollRun.findFirst({
      where:{siteId,salaryMonth,status:{in:[PayrollRunStatus.FINALIZED,PayrollRunStatus.UNLOCKED]}},
      orderBy:[{version:'desc'},{id:'desc'}],
      select:{
        id:true,version:true,status:true,
        snapshots:{
          orderBy:{employeeId:'asc'},
          select:{employeeId:true,employeeName:true,designationName:true},
        },
      },
    });
  }
}
