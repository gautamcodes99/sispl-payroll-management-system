import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { resolveEmployeeFullName } from '../../../common/utils/employee-name';
import { getEmployeeRelationshipName } from '../../service/employee-relationship-name';
import { normalizeEmployeePhoto } from '../../service/employee-photo';
import { FORM_I_EMPLOYEE_TYPES, FormIQueryDto } from './form-i-query.dto';
import { FormIRepository } from './form-i.repository';
import { FormIConflict, formICategory, selectFormIEmployees, splitFormIName } from './form-i.rules';

@Injectable()
export class FormIService {
  constructor(private readonly repository: FormIRepository) {}

  async getReport(query: FormIQueryDto) {
    const pattern = /^(?:19\d{2}|20\d{2}|2100)-(?:0[1-9]|1[0-2])-01$/;
    if (!pattern.test(query.fromMonth) || !pattern.test(query.toMonth) || query.fromMonth > query.toMonth) {
      throw new BadRequestException('Select a valid From Month and To Month in chronological order.');
    }
    if (!Number.isInteger(query.siteId) || query.siteId < 1) throw new BadRequestException('Select a valid Site.');
    const site = await this.repository.getSite(query.siteId);
    if (!site) throw new NotFoundException('Site not found.');
    const company = await this.repository.getCompany();
    if (!company) throw new NotFoundException('Company Profile not found.');
    const to = new Date(query.toMonth + 'T00:00:00Z');
    const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth()+1, 1));
    const employeeType = query.employeeType ?? 'WORKING';
    if (!FORM_I_EMPLOYEE_TYPES.includes(employeeType)) throw new BadRequestException('Select a valid Employee Type.');
    let employees: Awaited<ReturnType<FormIRepository['getEmployees']>>;
    const promotions = new Map<number, string>();
    if (employeeType === 'NEW_JOINED') {
      employees = await this.repository.getNewJoiners(site.id, new Date(query.fromMonth + 'T00:00:00Z'), end);
    } else {
      const runs = await this.repository.getRuns(end);
      let selection: ReturnType<typeof selectFormIEmployees>;
      try { selection = selectFormIEmployees(runs, site.id, query.fromMonth, query.toMonth); }
      catch (err) {
        if (err instanceof FormIConflict) throw new ConflictException(err.message);
        throw err;
      }
      const fetched = selection.length ? await this.repository.getEmployees(selection.map(item => item.latest.employeeId)) : [];
      const byId = new Map(fetched.map(employee => [employee.id, employee]));
      employees = selection.map(({ latest, promotion }) => {
        const employee = byId.get(latest.employeeId);
        if (!employee) throw new ConflictException(`Employee ${latest.employeeId} is missing from Employee Master.`);
        promotions.set(employee.id, promotion);
        return employee;
      });
    }
    const designationIds = [...new Set(employees.map(employee => employee.designationId))];
    const activeWages = designationIds.length ? await this.repository.getActiveWages(designationIds) : [];
    const wagesByDesignation = new Map<number, typeof activeWages[number]>();
    for (const wage of activeWages) {
      if (wagesByDesignation.has(wage.designationId)) {
        throw new ConflictException(`Multiple active Wage Masters for Designation ID ${wage.designationId}.`);
      }
      wagesByDesignation.set(wage.designationId, wage);
    }
    let invalidPhotoCount = 0;
    const rows = employees.map((employee, i) => {
      const { name, surname } = splitFormIName(resolveEmployeeFullName(employee));
      const activeWage = wagesByDesignation.get(employee.designationId);
      if (!activeWage) throw new ConflictException(`No active Wage Master for Employee ${employee.id} (${employee.designation.designationName}).`);
      // Both modes use the CURRENT ACTIVE Wage Master for the Employee Master designation.
      const wages = new Prisma.Decimal(activeWage.basic.toString()).plus(activeWage.da.toString());
      const pay = wages.plus(wages.mul(activeWage.hraPercentage.toString()).div(100)).toDecimalPlaces(2).toNumber();
      const promotion = promotions.get(employee.id) ?? '';
      let photo: string | null = null;
      try { photo = normalizeEmployeePhoto(employee.photo) ?? null; } catch { invalidPhotoCount++; }
      const designation = employee.designation.designationName;
      return {
        sno: i+1, employeeId: employee.id, name, surname, gender: employee.gender,
        relationshipName: getEmployeeRelationshipName(employee), dateOfBirth: employee.dateOfBirth,
        placeOfBirth: employee.placeOfBirth, nationality: employee.nationality, educationLevel: employee.educationLevel,
        joiningDate: employee.joiningDate, designation, category: formICategory(designation), employmentType: 'T',
        posting: 'Chakan', pay, promotion, phone: employee.phone, uanNumber: employee.uanNumber,
        panNumber: employee.panNumber, nomineeName: employee.nomineeName, familyDetails: employee.nomineeRelationship,
        pension: 'EPS', esicNumber: employee.esicNumber, aadhaarNumber: employee.aadhaarNumber,
        accountNumber: employee.accountNumber, bankName: employee.bankName, ifscCode: employee.ifscCode,
        presentAddress: employee.presentAddress, permanentAddress: employee.permanentAddress, serviceBookNo: employee.id,
        leftDate: employee.leftDate, leftReason: employee.leftReason, markOfIdentification: employee.markOfIdentification,
        photo, signature: '', remark: '',
      };
    });
    return { success: true, message: 'Form I fetched successfully.', data: {
      employeeType, siteId: site.id, siteName: site.siteName, fromMonth: query.fromMonth, toMonth: query.toMonth,
      establishment: 'Bajaj Auto Ltd, Chakan', employer: 'Saibaba Industrial Services Pvt. Ltd.',
      owner: 'Abdulkarim Abdulraheman Nadaf', panTan: [company.pan,company.tan].filter(Boolean).join(' / '),
      registration: company.gstin ?? '', invalidPhotoCount, rows,
    } };
  }
}
