import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AttendanceDashboardQueryDto } from './attendance-dashboard-query.dto';

const departmentSelect = {
  workType: { select: { site: { select: { id: true, siteName: true } } } },
} as const;

@Injectable()
export class AttendanceDashboardRepository {
  constructor(private readonly prisma: PrismaService) {}

  async scope(query: AttendanceDashboardQueryDto) {
    const [site, workType, department, designation] = await Promise.all([
      query.siteId === undefined ? null : this.prisma.site.findUnique({ where: { id: query.siteId }, select: { id: true } }),
      query.workTypeId === undefined ? null : this.prisma.workType.findUnique({ where: { id: query.workTypeId }, select: { id: true, siteId: true } }),
      query.departmentId === undefined ? null : this.prisma.department.findUnique({ where: { id: query.departmentId }, select: { id: true, workTypeId: true, workType: { select: { siteId: true } } } }),
      query.designationId === undefined ? null : this.prisma.designation.findUnique({ where: { id: query.designationId }, select: { id: true } }),
    ]);
    return { site, workType, department, designation };
  }

  async records(query: AttendanceDashboardQueryDto, from: Date, end: Date, day: Date) {
    const orgScoped = query.siteId !== undefined || query.workTypeId !== undefined || query.departmentId !== undefined;
    const department: Prisma.DepartmentWhereInput = {
      ...(query.departmentId !== undefined ? { id: query.departmentId } : {}),
      ...(query.workTypeId !== undefined ? { workTypeId: query.workTypeId } : {}),
      ...(query.siteId !== undefined ? { workType: { siteId: query.siteId } } : {}),
    };
    const where = {
      attendanceDate: { gte: from, lt: end },
      ...(orgScoped ? { department: { is: department } } : {}),
      ...(query.designationId !== undefined ? { designationId: query.designationId } : {}),
    };
    // A repeatable-read transaction keeps the read-only summaries consistent.
    return this.prisma.$transaction(async (tx) => {
      const [attendance, ot, active, marked] = await Promise.all([
        tx.attendance.findMany({ where, select: { employeeId: true, attendanceDate: true, shift: true, status: true, department: { select: departmentSelect } } }),
        tx.otAttendance.findMany({ where, select: { attendanceDate: true, otHours: true, department: { select: departmentSelect } } }),
        orgScoped ? null : tx.employee.findMany({ where: { status: 'ACTIVE', joiningDate: { lt: end }, ...(query.designationId !== undefined ? { designationId: query.designationId } : {}) }, select: { id: true } }),
        orgScoped ? null : tx.attendance.findMany({ where: { attendanceDate: { gte: day, lt: end } }, distinct: ['employeeId'], select: { employeeId: true } }),
      ]);
      return { attendance, ot, active, marked };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
}
