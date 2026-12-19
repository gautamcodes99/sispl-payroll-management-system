import { Injectable } from '@nestjs/common';
import { PayrollRunStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class FormIRepository {
  constructor(private readonly prisma: PrismaService) {}

  getSite(id: number) {
    return this.prisma.site.findUnique({ where: { id }, select: { id: true, siteName: true } });
  }
  getCompany() {
    return this.prisma.companyProfile.findUnique({
      where: { id: 1 },
      select: { pan: true, tan: true, gstin: true },
    });
  }
  // Read minimal historical snapshot fields; no current designation or wage master joins.
  getRuns(toExclusive: Date) {
    return this.prisma.payrollRun.findMany({
      where: { salaryMonth: { lt: toExclusive }, status: { in: [PayrollRunStatus.FINALIZED, PayrollRunStatus.UNLOCKED] } },
      select: {
        id: true, siteId: true, salaryMonth: true, status: true, version: true,
        snapshots: { select: {
          employeeId: true, siteId: true, designationId: true, designationName: true,
          monthlyBasic: true, monthlyDa: true, hraPercentage: true,
        } },
      },
      orderBy: [{ salaryMonth: 'asc' }, { version: 'desc' }, { id: 'desc' }],
    });
  }
  getEmployees(ids: number[]) {
    return this.prisma.employee.findMany({
      where: { id: { in: ids } },
      orderBy: { id: 'asc' },
      select: {
        id: true, fullName: true, firstName: true, lastName: true, gender: true,
        maritalStatus: true, fatherName: true, husbandName: true, wifeName: true,
        dateOfBirth: true, placeOfBirth: true, nationality: true, educationLevel: true,
        joiningDate: true, designation: { select: { designationName: true } },
        phone: true, uanNumber: true, panNumber: true, nomineeName: true,
        nomineeRelationship: true, esicNumber: true, aadhaarNumber: true,
        accountNumber: true, bankName: true, ifscCode: true, presentAddress: true,
        permanentAddress: true, leftDate: true, leftReason: true, markOfIdentification: true, photo: true,
      },
    });
  }
}
