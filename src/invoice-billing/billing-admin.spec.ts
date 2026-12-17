import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BillingAdminRepository } from './billing-admin.repository';
import { BillingAdminService } from './billing-admin.service';
import { BillingSettingDto, EditDescriptionDto } from './billing-admin.dto';

function fixture() {
  const repo = {
    nameKey: jest.fn(async (name: string) => name.toUpperCase()),
    create: jest.fn(),
    edit: jest.fn(),
    settings: jest.fn(),
    save: jest.fn(),
  };
  return {
    repo,
    service: new BillingAdminService(repo as unknown as BillingAdminRepository),
  };
}
describe('Invoice descriptions and reminders', () => {
  it('normalizes spacing and computes the key on the server', async () => {
    const { service, repo } = fixture();
    await service.create('  Site   Services ');
    expect(repo.create).toHaveBeenCalledWith({
      name: 'Site Services',
      nameKey: 'SITE SERVICES',
    });
  });
  it('rejects blank names', async () => {
    await expect(fixture().service.create('   ')).rejects.toThrow(
      BadRequestException,
    );
  });
  it('rejects an empty change', async () => {
    await expect(fixture().service.edit(1, {})).rejects.toThrow(
      BadRequestException,
    );
  });
  it.each([false, true])(
    'changes active status to %s without changing name',
    async (isActive) => {
      const { service, repo } = fixture();
      await service.edit(3, { isActive });
      expect(repo.edit).toHaveBeenCalledWith(3, { isActive });
    },
  );
  it('maps duplicate and missing rows', async () => {
    const { service, repo } = fixture();
    for (const [code, exception] of [
      ['P2002', ConflictException],
      ['P2025', NotFoundException],
    ] as const) {
      repo.edit.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('test', {
          code,
          clientVersion: '6.16.2',
        }),
      );
      await expect(service.edit(1, { name: 'OT' })).rejects.toThrow(exception);
    }
  });
  it('does not write settings on first read', async () => {
    const { service, repo } = fixture();
    expect(await service.settings()).toEqual({
      remindersEnabled: false,
      reminderDays: null,
    });
    expect(repo.save).not.toHaveBeenCalled();
  });
  it('requires a period when enabled', () => {
    expect(() => fixture().service.save({ remindersEnabled: true }, 1)).toThrow(
      BadRequestException,
    );
  });
  it('records the authenticated administrator', () => {
    const { service, repo } = fixture();
    service.save({ remindersEnabled: true, reminderDays: 15 }, 9);
    expect(repo.save).toHaveBeenCalledWith({
      remindersEnabled: true,
      reminderDays: 15,
      updatedById: 9,
    });
  });
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  it.each([0, -1, 1.5, 2147483648, '15'])(
    'rejects invalid days %s',
    async (reminderDays) => {
      await expect(
        pipe.transform(
          { remindersEnabled: true, reminderDays },
          { type: 'body', metatype: BillingSettingDto },
        ),
      ).rejects.toThrow(BadRequestException);
    },
  );
  it('rejects a client-supplied normalized key', async () => {
    await expect(
      pipe.transform(
        { nameKey: 'OVERRIDE' },
        { type: 'body', metatype: EditDescriptionDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
