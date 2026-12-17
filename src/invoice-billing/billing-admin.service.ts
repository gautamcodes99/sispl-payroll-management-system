import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BillingAdminRepository } from './billing-admin.repository';
import type {
  BillingSettingDto,
  EditDescriptionDto,
} from './billing-admin.dto';

@Injectable()
export class BillingAdminService {
  constructor(private readonly repo: BillingAdminRepository) {}
  list() {
    return this.repo.list();
  }
  private async description(input: string) {
    const name = input.trim().replace(/\s+/gu, ' ');
    if (
      !name ||
      /[\x00-\x1f\x7f]/u.test(name) ||
      Buffer.byteLength(name) > 2000
    )
      throw new BadRequestException(
        'Enter a valid description of up to 2000 UTF-8 bytes.',
      );
    const nameKey = await this.repo.nameKey(name);
    if (Buffer.byteLength(nameKey) > 2000)
      throw new BadRequestException('Description is too long.');
    return { name, nameKey };
  }
  private async write<T>(operation: () => Promise<T>) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002')
          throw new ConflictException(
            'Description already exists. Check inactive descriptions too.',
          );
        if (error.code === 'P2025')
          throw new NotFoundException('Invoice description not found.');
      }
      throw error;
    }
  }
  async create(input: string) {
    const data = await this.description(input);
    return this.write(() => this.repo.create(data));
  }
  async edit(id: number, body: EditDescriptionDto) {
    if (!Number.isInteger(id) || id < 1 || id > 2147483647)
      throw new BadRequestException('Invalid description ID.');
    if (body.name === undefined && body.isActive === undefined)
      throw new BadRequestException('Provide a name or active status.');
    const change =
      body.name === undefined ? {} : await this.description(body.name);
    return this.write(() =>
      this.repo.edit(id, {
        ...change,
        ...(body.isActive === undefined ? {} : { isActive: body.isActive }),
      }),
    );
  }
  async settings() {
    return (
      (await this.repo.settings()) ?? {
        remindersEnabled: false,
        reminderDays: null,
      }
    );
  }
  save(body: BillingSettingDto, userId: number) {
    const { remindersEnabled, reminderDays } = body;
    if (remindersEnabled && reminderDays == null)
      throw new BadRequestException('Enter the reminder interval in days.');
    return this.repo.save({
      remindersEnabled,
      reminderDays: reminderDays ?? null,
      updatedById: userId,
    });
  }
}
