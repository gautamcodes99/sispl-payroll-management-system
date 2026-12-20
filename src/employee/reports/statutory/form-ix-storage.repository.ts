import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

const metadata = {
  id:true, siteId:true, month:true, version:true, originalName:true,
  uploadedAt:true, uploadedBy:{select:{id:true,fullName:true}}, employeeCount:true, recordCount:true,
  payrollRunId:true,payrollVersion:true,payrollStatus:true,sha256:true,
} satisfies Prisma.StatutoryTimesheetUploadSelect;

@Injectable()
export class FormIxStorageRepository {
  constructor(private readonly prisma: PrismaService) {}
  list(siteId:number,month:Date) {
    return this.prisma.statutoryTimesheetUpload.findMany({where:{siteId,month},orderBy:{version:'desc'},select:metadata});
  }
  report(siteId:number,month:Date,id:number) {
    return this.prisma.statutoryTimesheetUpload.findFirst({
      where:{siteId,month,id},
      select:{siteId:true,month:true,version:true,id:true,payrollRunId:true,payrollVersion:true,payrollStatus:true,
        siteName:true,establishment:true,employer:true,owner:true,registration:true,
        records:{orderBy:[{employeeId:'asc'},{date:'asc'}],select:{employeeId:true,employeeName:true,designation:true,date:true,shift:true,status:true,inTime:true,outTime:true,manMinutes:true,otMinutes:true}},
      }
    });
  }
  original(siteId:number,month:Date,id:number) {
    return this.prisma.statutoryTimesheetUpload.findFirst({where:{siteId,month,id},select:{originalBytes:true,originalName:true}});
  }
  async save(data:Omit<Prisma.StatutoryTimesheetUploadUncheckedCreateInput,'version'>,
    records:Omit<Prisma.StatutoryTimesheetRecordCreateManyInput,'uploadId'>[],expectedVersion:number) {
    try {
      return await this.prisma.$transaction(async tx=>{
        const latest=await tx.statutoryTimesheetUpload.findFirst({where:{siteId:data.siteId,month:data.month},orderBy:{version:'desc'},select:{version:true}});
        const current=latest?.version??0;
        if(current!==expectedVersion)throw new ConflictException('A more recent timesheet exists. Refresh before replacing.');
        const upload=await tx.statutoryTimesheetUpload.create({data:{...data,version:current+1},select:metadata});
        for(let i=0;i<records.length;i+=1000)await tx.statutoryTimesheetRecord.createMany({data:records.slice(i,i+1000).map(r=>({...r,uploadId:upload.id}))});
        return upload;
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:60000});
    }catch(error){
      if(error instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2034'].includes(error.code))
        throw new ConflictException('Another upload was saved concurrently. Refresh before replacing.');
      throw error;
    }
  }
}
