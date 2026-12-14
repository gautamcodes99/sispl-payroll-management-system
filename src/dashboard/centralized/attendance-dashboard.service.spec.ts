import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AttendanceDashboardRepository } from './attendance-dashboard.repository';
import { AttendanceDashboardService } from './attendance-dashboard.service';
import { AttendanceDashboardQueryDto } from './attendance-dashboard-query.dto';

const query: AttendanceDashboardQueryDto = { month: '2026-12', fromDate: '2026-12-01', toDate: '2026-12-14' };
const day = new Date('2026-12-14T00:00:00Z');
function fixture() {
  const repository = {
    scope: jest.fn().mockResolvedValue({ site: null, workType: null, department: null, designation: null }),
    records: jest.fn().mockResolvedValue({
      attendance: [
        { employeeId: 1, attendanceDate: day, shift: 'FIRST', status: 'PRESENT', department: null },
        { employeeId: 1, attendanceDate: day, shift: 'SECOND', status: 'HALF_DAY', department: null },
      ],
      ot: [{ attendanceDate: day, otHours: new Prisma.Decimal('1.25'), department: null }, { attendanceDate: day, otHours: new Prisma.Decimal('2.50'), department: null }],
      active: [{ id: 1 }, { id: 2 }, { id: 3 }],
      marked: [{ employeeId: 1 }, { employeeId: 2 }],
    }),
  };
  return { repository, service: new AttendanceDashboardService(repository as unknown as AttendanceDashboardRepository) };
}
describe('Attendance Dashboard read-only service', () => {
  it('deduplicates headcounts, keeps separate raw shift counts and sums manual OT', async () => {
    const { service } = fixture();
    const { data } = await service.get(query);
    expect(data.daily.counts.PRESENT).toBe(1);
    expect(data.daily.counts.HALF_DAY).toBe(0);
    expect(data.period.statusRecords.HALF_DAY).toBe(1);
    expect(data.period.totalOtHours).toBe(3.75);
    expect(data.daily.activeEmployees).toBe(3);
    expect(data.daily.pending).toBe(1);
    expect(data.sites[0].siteId).toBeNull();
  });
  it('returns null for unsupported organisation-scoped population counts', async () => {
    const { service, repository } = fixture();
    repository.scope.mockResolvedValue({ site: { id: 1 }, workType: null, department: null, designation: null });
    repository.records.mockResolvedValue({ attendance: [], ot: [], active: null, marked: null });
    const { data } = await service.get({ ...query, siteId: 1 });
    expect(data.daily.activeEmployees).toBeNull();
    expect(data.daily.pending).toBeNull();
    expect(data.daily.markedEmployees).toBe(0);
  });
  it('rejects invalid and reversed dates before queries', async () => {
    const { service, repository } = fixture();
    await expect(service.get({ ...query, fromDate: '2026-02-30' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.get({ ...query, fromDate: '2026-12-15' })).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.scope).not.toHaveBeenCalled();
  });
  it('rejects missing scope records', async () => {
    const { service, repository } = fixture();
    await expect(service.get({ ...query, siteId: 123 })).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.records).not.toHaveBeenCalled();
  });
  it('rejects mismatched hierarchy', async () => {
    const { service, repository } = fixture();
    repository.scope.mockResolvedValue({ site: { id: 1 }, workType: { id: 2, siteId: 3 }, department: null, designation: null });
    await expect(service.get({ ...query, siteId: 1, workTypeId: 2 })).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.records).not.toHaveBeenCalled();
  });
});
