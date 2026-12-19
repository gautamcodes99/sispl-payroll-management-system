import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PayrollRunStatus } from '@prisma/client';
import { DesignationHistoryQueryDto } from './dto/designation-history-query.dto';
import { DesignationHistoryRepository } from './repository/designation-history.repository';
import { DesignationHistoryService } from './designation-history.service';
import {
  buildDesignationHistory, selectFinalizedHistoryRuns,
  type HistoryRun, type HistorySnapshot,
} from './designation-history.rules';

const snapshot = (employeeId: number, designationId = 1, designationName = 'Unskilled', siteId: number | null = 1): HistorySnapshot => ({
  employeeId, designationId, designationName, siteId,
  employeeName: 'Old Snapshot Name',
  employee: { fullName: 'Canonical ' + employeeId },
});
const run = (month: string, snapshots: HistorySnapshot[], extras: Partial<HistoryRun> = {}): HistoryRun => ({
  id: 1, siteId: 1, salaryMonth: new Date(month + '-01T00:00:00Z'), version: 1,
  status: 'FINALIZED', snapshots, ...extras,
});

describe('Designation History period rules', () => {
  it('groups by numeric ID, combines only consecutive identical designations and handles year boundaries', () => {
    const rows = buildDesignationHistory([
      run('2027-04', [snapshot(3600, 1), snapshot(3599)]),
      run('2027-02', [snapshot(3600, 2, 'Skilled')]),
      run('2026-12', [snapshot(3600)]),
      run('2027-01', [snapshot(3600)]),
      run('2027-03', [snapshot(3600, 1)]),
      run('2027-06', [snapshot(3600, 1)]),
    ]);
    expect(rows).toEqual([
      { employeeId: 3599, fullName: 'Canonical 3599', designation: 'Unskilled', fromMonth: '2027-04-01', toMonth: '2027-04-01' },
      { employeeId: 3600, fullName: 'Canonical 3600', designation: 'Unskilled', fromMonth: '2026-12-01', toMonth: '2027-01-01' },
      { employeeId: 3600, fullName: 'Canonical 3600', designation: 'Skilled', fromMonth: '2027-02-01', toMonth: '2027-02-01' },
      { employeeId: 3600, fullName: 'Canonical 3600', designation: 'Unskilled', fromMonth: '2027-03-01', toMonth: '2027-04-01' },
      { employeeId: 3600, fullName: 'Canonical 3600', designation: 'Unskilled', fromMonth: '2027-06-01', toMonth: '2027-06-01' },
    ]);
  });
  it('ignores superseded and unlocked runs, including an older finalized run for an unlocked scope', () => {
    const runs = [
      run('2026-01', [snapshot(3600)], { id: 1, status: 'SUPERSEDED' }),
      run('2026-01', [snapshot(3600, 2, 'Skilled')], { id: 2, version: 2 }),
      run('2026-02', [snapshot(3600)], { id: 3 }),
      run('2026-02', [snapshot(3600)], { id: 4, version: 2, status: 'UNLOCKED' }),
    ];
    expect(selectFinalizedHistoryRuns(runs).map(r => r.id)).toEqual([2]);
    expect(buildDesignationHistory(runs)).toHaveLength(1);
  });
  it('chooses latest version and id on a tie, never combines old versions', () => {
    const runs = [
      run('2026-01', [], { version: 2, id: 2 }),
      run('2026-01', [], { version: 2, id: 3 }),
      run('2026-01', [], { version: 1, id: 1 }),
    ];
    expect(selectFinalizedHistoryRuns(runs).map(r => r.id)).toEqual([3]);
  });
  it('uses legacy global runs only when no current site-wise run exists for that month', () => {
    const runs = [
      run('2026-01', [snapshot(3600, 1, 'Unskilled', null), snapshot(3601, 1, 'Unskilled', 2)], { siteId: null }),
      run('2026-02', [snapshot(3601, 2, 'Skilled', 2)], { siteId: null }),
      run('2026-02', [snapshot(3602)], { siteId: 1, status: 'UNLOCKED' }),
      run('2026-03', [snapshot(3601, 2, 'Skilled', 2)], { siteId: 2 }),
    ];
    expect(buildDesignationHistory(runs).map(r => r.employeeId)).toEqual([3600, 3601, 3601]);
    expect(buildDesignationHistory(runs, 2).map(r => r.fromMonth)).toEqual(['2026-01-01', '2026-03-01']);
    expect(buildDesignationHistory(runs, 1)).toEqual([]);
  });
  it('uses run site for site-wise payroll, stored snapshot site for legacy, and includes a transfer across sites in All Sites', () => {
    const runs = [
      run('2026-01', [snapshot(3600, 1, 'Unskilled', null)], { siteId: 1 }),
      run('2026-02', [snapshot(3600, 1, 'Unskilled', 1)], { siteId: 2 }),
    ];
    expect(buildDesignationHistory(runs)[0].toMonth).toBe('2026-02-01');
    expect(buildDesignationHistory(runs, 1)[0].toMonth).toBe('2026-01-01');
    expect(buildDesignationHistory(runs, 2)[0].fromMonth).toBe('2026-02-01');
  });
  it('searches the canonical Full Name or exact numeric employee ID', () => {
    const runs = [run('2026-01', [snapshot(3600), snapshot(3601)])];
    expect(buildDesignationHistory(runs, undefined, 'canonical 3601')[0].employeeId).toBe(3601);
    expect(buildDesignationHistory(runs, undefined, '3600')).toHaveLength(1);
    expect(buildDesignationHistory(runs, undefined, 'Old Snapshot Name')).toEqual([]);
    expect(buildDesignationHistory([], undefined, '3600')).toEqual([]);
  });
  it('does not merge separate designation labels/IDs and uses stored name as a fallback', () => {
    const rows = buildDesignationHistory([
      run('2026-01', [{ ...snapshot(3600), employee: {} }]),
      run('2026-02', [snapshot(3600, 1, 'Renamed')]),
      run('2026-03', [snapshot(3600, 2, 'Renamed')]),
    ]);
    expect(rows).toHaveLength(3);
    expect(rows[0].fullName).toBe('Old Snapshot Name');
  });
  it('deduplicates same employee/month designation across current site runs', () => {
    expect(buildDesignationHistory([
      run('2026-01', [snapshot(3600)], { siteId: 1 }),
      run('2026-01', [snapshot(3600)], { siteId: 2 }),
    ])).toHaveLength(1);
  });
});

describe('Designation History query and service', () => {
  const query = { fromMonth: '2026-01-01', toMonth: '2026-12-01' };
  const repository = {
    findSite: jest.fn(),
    findCurrentRuns: jest.fn(),
  };
  const service = new DesignationHistoryService(repository as unknown as DesignationHistoryRepository);
  beforeEach(() => {
    repository.findSite.mockReset().mockResolvedValue({ id: 1, siteName: 'Site One' });
    repository.findCurrentRuns.mockReset().mockResolvedValue([]);
  });
  it('validates month, optional Site and search using the existing DTO stack', () => {
    const good = plainToInstance(DesignationHistoryQueryDto, { ...query, siteId: '1', search: 'Name' });
    expect(validateSync(good)).toEqual([]);
    expect(good.siteId).toBe(1);
    for (const bad of [{ ...query, toMonth: '2026-13-01' }, { ...query, fromMonth: '2026-01-02' }, { ...query, siteId: '0' }, { ...query, search: 123 }, {}]) {
      expect(validateSync(plainToInstance(DesignationHistoryQueryDto, bad)).length).toBeGreaterThan(0);
    }
  });
  it('uses inclusive payroll months, numeric unique employee count and selected Site label', async () => {
    repository.findCurrentRuns.mockResolvedValue([
      run('2026-01', [snapshot(3600)]),
      run('2026-02', [snapshot(3600, 2, 'Skilled')]),
    ]);
    const result = await service.getReport({ ...query, siteId: 1, search: '3600' });
    expect(repository.findCurrentRuns).toHaveBeenCalledWith(new Date('2026-01-01T00:00:00Z'), new Date('2027-01-01T00:00:00Z'));
    expect(result.data).toMatchObject({ siteName: 'Site One', employeeCount: 1, reportType: 'DESIGNATION_HISTORY' });
    expect(result.data.rows).toHaveLength(2);
  });
  it('returns empty rows for months without finalized payroll', async () => {
    expect((await service.getReport(query)).data).toMatchObject({ employeeCount: 0, rows: [], siteName: 'All Sites' });
  });
  it('rejects reversed and malformed months before any read', async () => {
    await expect(service.getReport({ fromMonth: query.toMonth, toMonth: query.fromMonth })).rejects.toThrow(BadRequestException);
    await expect(service.getReport({ ...query, fromMonth: '2026-12-02' })).rejects.toThrow(BadRequestException);
    expect(repository.findCurrentRuns).not.toHaveBeenCalled();
  });
  it('rejects nonexistent Site', async () => {
    repository.findSite.mockResolvedValue(null);
    await expect(service.getReport({ ...query, siteId: 9999 })).rejects.toThrow(NotFoundException);
    expect(repository.findCurrentRuns).not.toHaveBeenCalled();
  });
  it('reports a conflict rather than arbitrarily assigning a designation when current finalized runs disagree', async () => {
    repository.findCurrentRuns.mockResolvedValue([
      run('2026-01', [snapshot(3600)], { siteId: 1 }),
      run('2026-01', [snapshot(3600, 2, 'Skilled')], { siteId: 2 }),
    ]);
    await expect(service.getReport(query)).rejects.toThrow(ConflictException);
  });
});

describe('Designation History read-only repository', () => {
  it('selects current candidates and historical designations without selecting photo/current designation', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const repository = new DesignationHistoryRepository({ payrollRun: { findMany } } as never);
    await repository.findCurrentRuns(new Date('2026-01-01Z'), new Date('2027-01-01Z'));
    expect(findMany).toHaveBeenCalledTimes(1);
    const args = findMany.mock.calls[0][0];
    expect(args.where.status.in).toEqual([PayrollRunStatus.FINALIZED, PayrollRunStatus.UNLOCKED]);
    expect(args.select.snapshots.select).toMatchObject({ employeeId: true, designationId: true, designationName: true, employee: { select: { fullName: true } } });
    expect(args.select.snapshots.select.employee.select).not.toHaveProperty('photo');
    expect(args.select.snapshots.select.employee.select).not.toHaveProperty('designation');
  });
});
