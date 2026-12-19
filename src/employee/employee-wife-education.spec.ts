import { BadRequestException, NotFoundException } from '@nestjs/common';
import { validateSync } from 'class-validator';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeProfileDto } from './dto/update-employee-profile.dto';
import { ImportEmployeeRowDto } from './dto/import-employees.dto';
import { EmployeeService } from './service/employee.service';
import { EmployeeRepository } from './repository/employee.repository';
import { getEmployeeRelationshipName } from './service/employee-relationship-name';

describe('New statutory form relationship mapping', () => {
  const names = { fatherName: ' Father ', husbandName: ' Husband ', wifeName: ' Wife ' };
  it.each([
    ['MALE', 'MARRIED', 'Wife'],
    ['MALE', 'UNMARRIED', 'Father'],
    ['FEMALE', 'MARRIED', 'Husband'],
    ['FEMALE', 'UNMARRIED', 'Father'],
    ['OTHER', 'MARRIED', null],
    ['MALE', '', null],
  ])('maps %s / %s to the specified relative', (gender, maritalStatus, expected) => {
    expect(getEmployeeRelationshipName({ ...names, gender, maritalStatus })).toBe(expected);
  });
  it('never substitutes father when the applicable spouse is missing', () => {
    expect(getEmployeeRelationshipName({ ...names, gender: 'MALE', maritalStatus: 'MARRIED', wifeName: ' ' })).toBeNull();
  });
});

describe('Employee Wife Name and Education Level DTOs', () => {
  it('accepts optional text and null values', () => {
    expect(validateSync(Object.assign(new UpdateEmployeeProfileDto(), { wifeName: 'Wife', educationLevel: null }))).toEqual([]);
    expect(validateSync(new UpdateEmployeeProfileDto())).toEqual([]);
  });
  it('rejects non-text values in profile and Excel rows', () => {
    const invalid = { wifeName: 123, educationLevel: false };
    for (const dto of [new UpdateEmployeeProfileDto(), new ImportEmployeeRowDto()]) {
      const errors = validateSync(Object.assign(dto, invalid)).map(e => e.property);
      expect(errors).toEqual(expect.arrayContaining(['wifeName', 'educationLevel']));
    }
    expect(validateSync(Object.assign(new CreateEmployeeDto(), { educationLevel: 2 })).map(e => e.property)).toContain('educationLevel');
  });
});

describe('Employee profile and Excel new-field mappings', () => {
  const employee = { id: 3600, gender: 'MALE', maritalStatus: 'MARRIED', wifeName: 'Existing wife', fatherName: 'Father' };
  let repo: {
    getEmployeeById: jest.Mock;
    updateEmployeeProfile: jest.Mock;
    findActiveDesignationsForImport: jest.Mock;
    findExistingEmployeeEmails: jest.Mock;
    importEmployees: jest.Mock;
  };
  let service: EmployeeService;
  beforeEach(() => {
    repo = {
      getEmployeeById: jest.fn().mockResolvedValue(employee),
      updateEmployeeProfile: jest.fn().mockResolvedValue(employee),
      findActiveDesignationsForImport: jest.fn().mockResolvedValue([{ id: 1, designationName: 'Skilled' }]),
      findExistingEmployeeEmails: jest.fn().mockResolvedValue([]),
      importEmployees: jest.fn().mockResolvedValue([{ id: 3600 }]),
    };
    service = new EmployeeService(repo as unknown as EmployeeRepository);
  });
  it('stores trimmed new fields for a married male', async () => {
    await service.updateEmployeeProfile(3600, { wifeName: ' Wife ', educationLevel: ' ITI ' });
    expect(repo.updateEmployeeProfile).toHaveBeenCalledWith(3600, expect.objectContaining({ wifeName: 'Wife', educationLevel: 'ITI' }));
  });
  it('preserves omitted fields and accepts explicit clearing', async () => {
    await service.updateEmployeeProfile(3600, { firstName: 'Name' });
    expect(repo.updateEmployeeProfile.mock.calls[0][1]).not.toHaveProperty('wifeName');
    expect(repo.updateEmployeeProfile.mock.calls[0][1]).not.toHaveProperty('educationLevel');
    await service.updateEmployeeProfile(3600, { wifeName: null, educationLevel: ' ' });
    expect(repo.updateEmployeeProfile.mock.calls[1][1]).toMatchObject({ wifeName: null, educationLevel: null });
  });
  it('clears wife when status or gender no longer qualifies', async () => {
    await service.updateEmployeeProfile(3600, { maritalStatus: 'UNMARRIED', wifeName: 'Ignored' });
    await service.updateEmployeeProfile(3600, { gender: 'FEMALE', husbandName: 'Husband', wifeName: 'Ignored' });
    expect(repo.updateEmployeeProfile.mock.calls[0][1].wifeName).toBeNull();
    expect(repo.updateEmployeeProfile.mock.calls[1][1]).toMatchObject({ wifeName: null, husbandName: 'Husband' });
  });
  it('rejects a missing employee without writing', async () => {
    repo.getEmployeeById.mockResolvedValue(null);
    await expect(service.updateEmployeeProfile(9999, { wifeName: 'Wife' })).rejects.toThrow(NotFoundException);
    expect(repo.updateEmployeeProfile).not.toHaveBeenCalled();
  });
  const row = { rowNumber: 2, firstName: 'Employee', designation: 'Skilled', joiningDate: '2026-12-01', basicSalary: 10000 };
  it('normalizes import rows and accepts old templates', async () => {
    const employees: ImportEmployeeRowDto[] = [
      { ...row, gender: 'MALE', maritalStatus: 'MARRIED', wifeName: ' Wife ', educationLevel: ' ITI ' },
      { ...row, rowNumber: 3, gender: 'FEMALE', maritalStatus: 'MARRIED', wifeName: 'Ignored', husbandName: 'Husband' },
      { ...row, rowNumber: 4 },
    ];
    await service.importEmployees({ employees });
    const mapped = repo.importEmployees.mock.calls[0][0];
    expect(mapped[0].row).toMatchObject({ wifeName: 'Wife', educationLevel: 'ITI' });
    expect(mapped[1].row).toMatchObject({ wifeName: null, husbandName: 'Husband', educationLevel: null });
    expect(mapped[2].row).toMatchObject({ wifeName: null, educationLevel: null });
  });
  it('does not insert a workbook containing an invalid row', async () => {
    await expect(service.importEmployees({ employees: [{ ...row, designation: 'Unknown', wifeName: 'Wife' }] })).rejects.toThrow(BadRequestException);
    expect(repo.importEmployees).not.toHaveBeenCalled();
  });
});

describe('Employee repository new fields', () => {
  it('persists education on initial creation and includes both fields in detail/export', async () => {
    const create = jest.fn().mockResolvedValue({});
    const findUnique = jest.fn().mockResolvedValue({});
    const findMany = jest.fn().mockResolvedValue([]);
    const repository = new EmployeeRepository({ employee: { create, findUnique, findMany } } as never);
    await repository.createEmployee({ firstName: 'Employee', educationLevel: ' ITI ', joiningDate: '2026-12-01', designationId: 1, basicSalary: 10000 });
    await repository.getEmployeeById(3600);
    await repository.getEmployeesForExport();
    expect(create.mock.calls[0][0].data.educationLevel).toBe('ITI');
    expect(findUnique.mock.calls[0][0].select).toMatchObject({ wifeName: true, educationLevel: true });
    expect(findMany.mock.calls[0][0].select).toMatchObject({ wifeName: true, educationLevel: true });
    expect(findMany.mock.calls[0][0].select).not.toHaveProperty('photo');
  });
});
