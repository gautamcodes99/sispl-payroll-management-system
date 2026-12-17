import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const fields = { id: true, name: true, isActive: true } as const;
const settingsFields = { remindersEnabled: true, reminderDays: true } as const;
@Injectable()
export class BillingAdminRepository {
  constructor(private readonly db: PrismaService) {}
  list() {
    return this.db.invoiceDescription.findMany({
      select: fields,
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
    });
  }
  // Match the database CHECK constraint even for locale-sensitive names.
  async nameKey(name: string) {
    const [row] = await this.db.$queryRaw<
      { key: string }[]
    >`SELECT upper(btrim(${name}::text)) AS key`;
    return row.key;
  }
  create(data: { name: string; nameKey: string }) {
    return this.db.invoiceDescription.create({ data, select: fields });
  }
  edit(
    id: number,
    data: { name?: string; nameKey?: string; isActive?: boolean },
  ) {
    return this.db.invoiceDescription.update({
      where: { id },
      data,
      select: fields,
    });
  }
  settings() {
    return this.db.billingSetting.findUnique({
      where: { id: 1 },
      select: settingsFields,
    });
  }
  save(data: {
    remindersEnabled: boolean;
    reminderDays: number | null;
    updatedById: number;
  }) {
    return this.db.billingSetting.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: data,
      select: settingsFields,
    });
  }
}
