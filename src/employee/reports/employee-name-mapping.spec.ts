import { EmployeeReportsRepository } from './repository/employee-reports.repository';
import { EmployeeReportsService } from './employee-reports.service';

describe('Employee reports name mapping', () => {
  const employee = {
    id: 3600,
    fullName: 'Canonical Name',
    firstName: 'Old',
    lastName: 'Components',
    gender: 'MALE',
    maritalStatus: 'UNMARRIED',
    fatherName: 'Father Name',
    husbandName: null,
    dateOfBirth: new Date('1990-01-01'),
    joiningDate: new Date('2026-12-01'),
    leftDate: new Date('2026-12-15'),
    permanentAddress: 'Address',
    nomineeName: 'Nominee Name',
    nomineeRelationship: 'Father',
    aadhaarNumber: null,
    panNumber: null,
    phone: null,
    uanNumber: null,
    esicNumber: null,
    designation: { id: 1, designationName: 'Skilled' },
    status: 'INACTIVE',
    attendanceDerivedLastWorkingDate: new Date('2026-12-14'),
  };
  const repository = {
    getJoiningRegisterEmployees: jest.fn().mockResolvedValue([employee]),
    getLeftEmployees: jest.fn().mockResolvedValue([employee]),
  };
  const service = new EmployeeReportsService(repository as unknown as EmployeeReportsRepository);

  it('maps Joining Register Employee Name to Full Name without altering other fields', async () => {
    const report = await service.getJoiningRegister({ month: '2026-12-01' });
    expect(report.data.employees[0]).toMatchObject({
      employeeId: 3600,
      employeeName: 'Canonical Name',
      fatherOrHusbandName: 'Father Name',
    });
    expect(report.data.employeeCount).toBe(1);
  });

  it('maps Left Employee Name to Full Name and retains confirmed HR leaving date', async () => {
    const report = await service.getLeftEmployeeReport({ fromDate: '2026-12-01', toDate: '2026-12-31' });
    expect(report.data.employees[0]).toMatchObject({
      employeeId: 3600,
      employeeName: 'Canonical Name',
      lastWorkingDate: employee.leftDate,
      designation: 'Skilled',
      status: 'INACTIVE',
    });
    expect(report.data.employeeCount).toBe(1);
  });
});
