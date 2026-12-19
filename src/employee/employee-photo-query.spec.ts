import type { PrismaService } from '../prisma/prisma.service';
import { ManualDeductionRepository } from '../manual-deduction/repository/manual-deduction.repository';
import { VariableAllowanceRepository } from '../variable-allowance/repository/variable-allowance.repository';

describe('Employee photo exclusion from payroll data queries', () => {
  const salaryMonth = new Date('2026-12-01T00:00:00.000Z');
  const employeeId = 3600;
  const siteId = 1;
  const recordId = 42;
  const data = {
    employee: { connect: { id: employeeId } },
    site: { connect: { id: siteId } },
    salaryMonth,
  };

  const employeeSelection = {
    omit: { photo: true },
    include: { designation: true },
  };

  const payrollRelations = {
    site: true,
    employee: employeeSelection,
  };

  function makeMocks() {
    const delegate = () => ({
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    });
    const prisma = {
      employee: delegate(),
      manualDeduction: delegate(),
      variableAllowance: delegate(),
    };
    const service = prisma as unknown as PrismaService;
    return {
      prisma,
      manual: new ManualDeductionRepository(service),
      allowance: new VariableAllowanceRepository(service),
    };
  }

  it('excludes photos from the allowance employee lookup', async () => {
    const { prisma, allowance } = makeMocks();
    await allowance.findEmployeeById(employeeId);
    expect(prisma.employee.findUnique).toHaveBeenCalledWith({
      where: { id: employeeId },
      ...employeeSelection,
    });
  });

  it('excludes photos from allowance list rows and preserves site/month filtering', async () => {
    const { prisma, allowance } = makeMocks();
    await allowance.findAll(siteId, employeeId, salaryMonth);
    expect(prisma.variableAllowance.findMany).toHaveBeenCalledWith({
      where: { siteId, employeeId, salaryMonth },
      include: payrollRelations,
      orderBy: [{ salaryMonth: 'desc' }, { employeeId: 'asc' }],
    });
  });

  it('excludes photos from created allowance responses', async () => {
    const { prisma, allowance } = makeMocks();
    await allowance.create(data);
    expect(prisma.variableAllowance.create).toHaveBeenCalledWith({
      data,
      include: payrollRelations,
    });
  });

  it('excludes photos from individual allowance responses', async () => {
    const { prisma, allowance } = makeMocks();
    await allowance.findById(recordId);
    expect(prisma.variableAllowance.findUnique).toHaveBeenCalledWith({
      where: { id: recordId },
      include: payrollRelations,
    });
  });

  it('excludes photos from updated allowance responses', async () => {
    const { prisma, allowance } = makeMocks();
    const update = { conveyance: 125 };
    await allowance.update(recordId, update);
    expect(prisma.variableAllowance.update).toHaveBeenCalledWith({
      where: { id: recordId },
      data: update,
      include: payrollRelations,
    });
  });

  it('excludes photos from the deduction employee lookup', async () => {
    const { prisma, manual } = makeMocks();
    await manual.findEmployeeById(employeeId);
    expect(prisma.employee.findUnique).toHaveBeenCalledWith({
      where: { id: employeeId },
      ...employeeSelection,
    });
  });

  it('excludes photos from bulk deduction employee lookups', async () => {
    const { prisma, manual } = makeMocks();
    await manual.findEmployeesByIds([employeeId]);
    expect(prisma.employee.findMany).toHaveBeenCalledWith({
      where: { id: { in: [employeeId] } },
      ...employeeSelection,
      orderBy: { id: 'asc' },
    });
  });

  it('preserves the empty deduction employee lookup behavior', async () => {
    const { prisma, manual } = makeMocks();
    await expect(manual.findEmployeesByIds([])).resolves.toEqual([]);
    expect(prisma.employee.findMany).not.toHaveBeenCalled();
  });

  it('excludes photos from deduction list rows and preserves site/month filtering', async () => {
    const { prisma, manual } = makeMocks();
    await manual.findAll(siteId, employeeId, salaryMonth);
    expect(prisma.manualDeduction.findMany).toHaveBeenCalledWith({
      where: { siteId, employeeId, salaryMonth },
      include: payrollRelations,
      orderBy: [{ salaryMonth: 'desc' }, { employeeId: 'asc' }],
    });
  });

  it('excludes photos from legacy internal deduction reads', async () => {
    const { prisma, manual } = makeMocks();
    await manual.findAllLegacy(employeeId, salaryMonth);
    expect(prisma.manualDeduction.findMany).toHaveBeenCalledWith({
      where: { employeeId, salaryMonth },
      include: payrollRelations,
      orderBy: [{ salaryMonth: 'desc' }, { employeeId: 'asc' }],
    });
  });

  it('excludes photos from created deduction responses', async () => {
    const { prisma, manual } = makeMocks();
    await manual.create(data);
    expect(prisma.manualDeduction.create).toHaveBeenCalledWith({
      data,
      include: payrollRelations,
    });
  });

  it('excludes photos from individual deduction responses', async () => {
    const { prisma, manual } = makeMocks();
    await manual.findById(recordId);
    expect(prisma.manualDeduction.findUnique).toHaveBeenCalledWith({
      where: { id: recordId },
      include: payrollRelations,
    });
  });

  it('excludes photos from updated deduction responses', async () => {
    const { prisma, manual } = makeMocks();
    const update = { canteen: 100 };
    await manual.update(recordId, update);
    expect(prisma.manualDeduction.update).toHaveBeenCalledWith({
      where: { id: recordId },
      data: update,
      include: payrollRelations,
    });
  });
});
