import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DashboardRepository } from '../dashboard.repository';
import { AttendanceDashboardService } from './attendance-dashboard.service';
import { ManagementDashboardService } from './management-dashboard.service';

const query = { month: '2026-12', fromDate: '2026-12-01', toDate: '2026-12-14' };
function fixture() {
  const repository = {
    countEmployees: jest.fn().mockResolvedValue(10),
    countActiveEmployees: jest.fn().mockResolvedValue(8),
    countNewJoiners: jest.fn().mockResolvedValue(3),
  };
  const daily = { markedEmployees: 4, counts: { PRESENT: 4 }, activeEmployees: 8, pending: 4, otHours: 2.5 };
  const period = { statusRecords: { PRESENT: 12 }, totalOtHours: 10.5 };
  const attendance = { get: jest.fn().mockResolvedValue({ success: true, data: { daily, period, sites: [], privateTestField: 'not returned' } }) };
  const service = new ManagementDashboardService(repository as unknown as DashboardRepository, attendance as unknown as AttendanceDashboardService);
  return { service, repository, attendance, daily, period };
}

describe('Management Dashboard read-only service', () => {
  it('preserves the existing company-wide employee summary and month boundaries', async () => {
    const { service, repository } = fixture();
    const { data } = await service.get(query);
    expect(data.employees).toEqual({ total: 10, active: 8, inactive: 2, newJoiners: 3 });
    expect(repository.countNewJoiners).toHaveBeenCalledWith(new Date('2026-12-01T00:00:00Z'), new Date('2027-01-01T00:00:00Z'));
  });
  it('reuses attendance output and returns only daily and period summary', async () => {
    const { service, attendance, daily, period } = fixture();
    expect((await service.get(query)).data.attendance).toEqual({ daily, period });
    expect(attendance.get).toHaveBeenCalledWith(query);
  });
  it('returns unavailable population counts for a site rather than inventing assignments', async () => {
    const { service, repository, attendance } = fixture();
    const scoped = { ...query, siteId: 5 };
    expect((await service.get(scoped)).data.employees).toEqual({ total: null, active: null, inactive: null, newJoiners: null });
    expect(attendance.get).toHaveBeenCalledWith(scoped);
    expect(repository.countEmployees).not.toHaveBeenCalled();
    expect(repository.countActiveEmployees).not.toHaveBeenCalled();
    expect(repository.countNewJoiners).not.toHaveBeenCalled();
  });
  it('rejects invalid calendar dates and reversed range before reading data', async () => {
    const { service, attendance, repository } = fixture();
    await expect(service.get({ ...query, month: '2026-13' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.get({ ...query, toDate: '2026-12-32' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.get({ ...query, fromDate: '2026-12-15' })).rejects.toBeInstanceOf(BadRequestException);
    expect(attendance.get).not.toHaveBeenCalled();
    expect(repository.countEmployees).not.toHaveBeenCalled();
  });
  it('preserves missing-site errors from the Attendance Dashboard', async () => {
    const { service, attendance, repository } = fixture();
    attendance.get.mockRejectedValue(new NotFoundException('Dashboard filter record not found.'));
    await expect(service.get({ ...query, siteId: 999 })).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.countEmployees).not.toHaveBeenCalled();
  });
});
