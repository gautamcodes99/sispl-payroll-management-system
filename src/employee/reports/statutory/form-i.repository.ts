import { Injectable } from '@nestjs/common';
import { PayrollRunStatus, Prisma, WageMasterStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

const employeeSelect = {
  id: true, designationId: true, fullName: true, firstName: true, lastName: true, gender: true,
  maritalStatus: true, fatherName: true, husbandName: true, wifeName: true,
  dateOfBirth: true, placeOfBirth: true, nationality: true, educationLevel: true,
  joiningDate: true, designation: { select: { designationName: true } },
  phone: true, uanNumber: true, panNumber: true, nomineeName: true,
  nomineeRelationship: true, esicNumber: true, aadhaarNumber: true,
  accountNumber: true, bankName: true, ifscCode: true, presentAddress: true,
  permanentAddress: true, leftDate: true, leftReason: true, markOfIdentification: true, photo: true,
} satisfies Prisma.EmployeeSelect;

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
  getNewJoiners(siteId: number, from: Date, toExclusive: Date) {
    return this.prisma.employee.findMany({
      where: {
        joiningDate: { gte: from, lt: toExclusive },
        attendances: { some: {
          attendanceDate: { gte: from, lt: toExclusive },
          department: { workType: { siteId } },
        } },
      },
      orderBy: { id: 'asc' },
      select: employeeSelect,
    });
  }
  getActiveWages(designationIds: number[]) {
    return this.prisma.wageMaster.findMany({
      where: { designationId: { in: designationIds }, status: WageMasterStatus.ACTIVE },
      select: { designationId: true, basic: true, da: true, hraPercentage: true },
      orderBy: { id: 'asc' },
    });
  }
  getEmployees(ids: number[]) {
    return this.prisma.employee.findMany({
      where: { id: { in: ids } },
      orderBy: { id: 'asc' },
      select: employeeSelect,
    });
  }
}
