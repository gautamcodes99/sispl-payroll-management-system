import { BadRequestException } from '@nestjs/common';
import { EMPLOYEE_PHOTO_MAX_BYTES, normalizeEmployeePhoto } from './service/employee-photo';
import { EmployeeService } from './service/employee.service';
import { EmployeeRepository } from './repository/employee.repository';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2kAAAAASUVORK5CYII=';

describe('Employee photo validation', () => {
  it('preserves omission and permits explicit removal', () => {
    expect(normalizeEmployeePhoto(undefined)).toBeUndefined();
    expect(normalizeEmployeePhoto(null)).toBeNull();
    expect(normalizeEmployeePhoto('')).toBeNull();
  });
  it('accepts PNG and normalizes JPG to JPEG', () => {
    expect(normalizeEmployeePhoto(png)).toBe(png);
    const encoded = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==';
    expect(normalizeEmployeePhoto('data:image/jpg;base64,' + encoded)).toBe('data:image/jpeg;base64,' + encoded);
  });
  it('rejects data of the wrong type and remote URLs', () => {
    for (const photo of ['https://example.com/photo.png', png.replace('image/png','image/jpeg'), 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,not-an-image']) {
      expect(() => normalizeEmployeePhoto(photo)).toThrow(BadRequestException);
    }
  });
  it('rejects a decoded image greater than 200 KiB', () => {
    const bytes = Buffer.alloc(EMPLOYEE_PHOTO_MAX_BYTES + 1);
    expect(() => normalizeEmployeePhoto('data:image/jpeg;base64,' + bytes.toString('base64'))).toThrow('200 KB');
  });
});

describe('Employee enhancement service mappings', () => {
  const employee = { id: 3600, firstName: 'Gautam Ramesh Kumar', lastName: '', gender: null, maritalStatus: null };
  let repo: { createEmployee: jest.Mock; getEmployeeById: jest.Mock; updateEmployeeProfile: jest.Mock };
  let service: EmployeeService;
  beforeEach(() => {
    repo = { createEmployee: jest.fn().mockResolvedValue(employee), getEmployeeById: jest.fn().mockResolvedValue(employee), updateEmployeeProfile: jest.fn().mockResolvedValue(employee) };
    service = new EmployeeService(repo as unknown as EmployeeRepository);
  });
  it('retains name components and passes optional new fields and verified photo on create', async () => {
    const dto = { firstName: 'Gautam Ramesh Kumar', lastName: '', joiningDate: '2026-12-18', designationId: 1, basicSalary: 0, placeOfBirth: 'Pune', nationality: 'Indian', markOfIdentification: 'Birthmark', dept: 'Assembly', photo: png };
    await service.create(dto);
    expect(repo.createEmployee).toHaveBeenCalledWith(dto);
  });
  it('rejects invalid photo before repository create', async () => {
    await expect(service.create({firstName:'Employee', joiningDate:'2026-12-18', designationId:1, basicSalary:0, photo:'invalid'})).rejects.toThrow(BadRequestException);
    expect(repo.createEmployee).not.toHaveBeenCalled();
  });
  it('normalizes optional profile fields and supports clearing photo', async () => {
    await service.updateEmployeeProfile(3600, { placeOfBirth:' Pune ', nationality:' ', markOfIdentification:' Mark ', photo:null });
    expect(repo.updateEmployeeProfile).toHaveBeenCalledWith(3600, expect.objectContaining({placeOfBirth:'Pune', nationality:null, markOfIdentification:'Mark', photo:null}));
  });
  it('does not overwrite photo when omitted', async () => {
    await service.updateEmployeeProfile(3600, { firstName:' New Name ' });
    expect(repo.updateEmployeeProfile.mock.calls[0][1]).not.toHaveProperty('photo');
  });
  it('rejects an invalid photo on update before writing', async () => {
    await expect(service.updateEmployeeProfile(3600,{photo:'invalid'})).rejects.toThrow(BadRequestException);
    expect(repo.updateEmployeeProfile).not.toHaveBeenCalled();
  });
});
