import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { resolveEmployeeFullName } from '../../../common/utils/employee-name';
import { getEmployeeRelationshipName } from '../../service/employee-relationship-name';
import { normalizeEmployeePhoto } from '../../service/employee-photo';
import { FormIQueryDto } from './form-i-query.dto';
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
    const runs = await this.repository.getRuns(end);
    let selection: ReturnType<typeof selectFormIEmployees>;
    try { selection = selectFormIEmployees(runs, query.siteId, query.fromMonth, query.toMonth); }
    catch (err) {
      if (err instanceof FormIConflict) throw new ConflictException(err.message);
      throw err;
    }
    const employees = selection.length ? await this.repository.getEmployees(selection.map(item=>item.latest.employeeId)) : [];
    const byId = new Map(employees.map(employee=>[employee.id, employee]));
    let invalidPhotoCount = 0;
    const rows = selection.map(({latest,promotion},i)=>{
      const employee = byId.get(latest.employeeId);
      if (!employee) throw new ConflictException(`Employee ${latest.employeeId} is missing from Employee Master.`);
      const { name, surname } = splitFormIName(resolveEmployeeFullName(employee));
      // Full monthly pay scale, not attendance-earned wages.
      const wages = new Prisma.Decimal(latest.monthlyBasic.toString()).plus(latest.monthlyDa.toString());
      const pay = wages.plus(wages.mul(latest.hraPercentage.toString()).div(100)).toDecimalPlaces(2).toNumber();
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
      siteId: site.id, siteName: site.siteName, fromMonth: query.fromMonth, toMonth: query.toMonth,
      establishment: 'Bajaj Auto Ltd, Chakan', employer: 'Saibaba Industrial Services Pvt. Ltd.',
      owner: 'Abdulkarim Abdulraheman Nadaf', panTan: [company.pan,company.tan].filter(Boolean).join(' / '),
      registration: company.gstin ?? '', invalidPhotoCount, rows,
    } };
  }
}
