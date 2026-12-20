import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FormIxService } from './form-ix.service';
import { FormIxRepository } from './form-ix.repository';

describe('Form IX payroll roster', () => {
  const repository = {
    getSite: jest.fn(), getCompany: jest.fn(), getRun: jest.fn(),
  };
  const service = new FormIxService(repository as unknown as FormIxRepository);
  const query = { siteId: 1, month: '2026-11-01' };
  beforeEach(() => {
    jest.resetAllMocks();
    repository.getSite.mockResolvedValue({ id: 1, siteName: 'Bajaj Auto Ltd', city: 'Chakan' });
    repository.getCompany.mockResolvedValue({ companyName: 'Saibaba Industrial Services Pvt. Ltd.', gstin: 'GST' });
    repository.getRun.mockResolvedValue({ id: 7, version: 2, status: 'FINALIZED', snapshots: [
      { employeeId: 3600, employeeName: 'FULL NAME', designationName: 'Skilled' },
    ] });
  });
  it('returns only the selected payroll roster and report headers', async () => {
    const result = await service.getReport(query);
    expect(repository.getRun).toHaveBeenCalledWith(1, new Date('2026-11-01T00:00:00Z'));
    expect(result.data).toMatchObject({ establishment: 'Bajaj Auto Ltd, Chakan', registration: 'GST',
      employees: [{ employeeId: 3600, employeeName: 'FULL NAME', designation: 'Skilled' }] });
  });
  it('rejects invalid site', async () => {
    await expect(service.getReport({ ...query, siteId: 0 })).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.getRun).not.toHaveBeenCalled();
  });
  it('rejects invalid month', async () => {
    await expect(service.getReport({ ...query, month: '2026-11-02' })).rejects.toBeInstanceOf(BadRequestException);
  });
  it('rejects missing site', async () => {
    repository.getSite.mockResolvedValue(null);
    await expect(service.getReport(query)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('rejects missing company', async () => {
    repository.getCompany.mockResolvedValue(null);
    await expect(service.getReport(query)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('rejects missing payroll run', async () => {
    repository.getRun.mockResolvedValue(null);
    await expect(service.getReport(query)).rejects.toBeInstanceOf(NotFoundException);
  });
});
