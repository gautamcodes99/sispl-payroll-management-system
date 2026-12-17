import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
const include = {
  site: { select: { siteName: true } },
  payment: true,
} as const;
export type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof include }>;
export class InvoiceTx {
  constructor(private readonly tx: Prisma.TransactionClient) {}
  async lock(id: number) {
    await this.tx.$queryRaw`SELECT id FROM "Invoice" WHERE id=${id} FOR UPDATE`;
    return this.tx.invoice.findUnique({ where: { id }, include });
  }
  async site(id: number) {
    return (
      await this.tx.$queryRaw<
        { status: string }[]
      >`SELECT status FROM "Site" WHERE id=${id} FOR SHARE`
    )[0];
  }
  async description(id: number) {
    return (
      await this.tx.$queryRaw<
        { name: string; isActive: boolean }[]
      >`SELECT name,"isActive" FROM "InvoiceDescription" WHERE id=${id} FOR SHARE`
    )[0];
  }
  async numberKey(value: string) {
    const [row] = await this.tx.$queryRaw<
      { key: string }[]
    >`SELECT upper(btrim(${value}::text)) AS key`;
    return row.key;
  }
  create(data: Prisma.InvoiceUncheckedCreateInput) {
    return this.tx.invoice.create({ data, include });
  }
  update(id: number, data: Prisma.InvoiceUncheckedUpdateInput) {
    return this.tx.invoice.update({ where: { id }, data, include });
  }
  resolve(invoiceId: number) {
    return this.tx.invoiceNotification.updateMany({
      where: { invoiceId, resolvedAt: null },
      data: { resolvedAt: new Date() },
    });
  }
}
@Injectable()
export class InvoiceRepository {
  constructor(private readonly db: PrismaService) {}
  write<T>(operation: (repo: InvoiceTx) => Promise<T>) {
    return this.db.$transaction((tx) => operation(new InvoiceTx(tx)), {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    });
  }
  list(where: Prisma.InvoiceWhereInput) {
    return this.db.$transaction(
      (tx) =>
        tx.invoice.findMany({
          where,
          include,
          orderBy: [{ invoiceDate: 'desc' }, { id: 'desc' }],
        }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  one(id: number) {
    return this.db.$transaction(
      (tx) => tx.invoice.findUnique({ where: { id }, include }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
