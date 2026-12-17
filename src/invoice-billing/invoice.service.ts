import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import type {
  CancelInvoiceDto,
  EditInvoiceDto,
  InvoiceDto,
  InvoiceFilterDto,
  ReceiptDto,
} from './invoice.dto';
import {
  InvoiceRepository,
  InvoiceTx,
  type InvoiceRow,
} from './invoice.repository';
import {
  type Action,
  allow,
  calculate,
  clean,
  dateOnly,
  financialYear,
  isoDay,
  required,
  todayIndia,
  validateReceived,
} from './invoice.rules';

export function invoiceWhere(q: InvoiceFilterDto): Prisma.InvoiceWhereInput {
  const where: Prisma.InvoiceWhereInput = {
    siteId: q.siteId,
    descriptionId: q.descriptionId,
    financialYearStart: q.financialYearStart,
  };
  if (q.billingMonth) where.billingMonth = dateOnly(q.billingMonth + '-01');
  if (q.status) {
    where.cancelledAt = q.status === 'CANCELLED' ? { not: null } : null;
    if (q.status !== 'CANCELLED')
      where.payment = q.status === 'RECEIVED' ? { isNot: null } : { is: null };
  }
  return where;
}
export function presentInvoice(r: InvoiceRow, today = todayIndia()) {
  const status = r.cancelledAt
    ? 'CANCELLED'
    : r.payment
      ? 'RECEIVED'
      : 'PENDING';
  const net = r.netReceivable.toFixed(2);
  return {
    id: r.id,
    invoiceNumber: r.invoiceNumber,
    invoiceDate: isoDay(r.invoiceDate),
    billingMonth: isoDay(r.billingMonth).slice(0, 7),
    financialYearStart: r.financialYearStart,
    siteId: r.siteId,
    siteName: r.site.siteName,
    descriptionId: r.descriptionId,
    description: r.descriptionSnapshot,
    remarks: r.remarks,
    taxableAmount: r.taxableAmount.toFixed(2),
    gstAmount: r.gstAmount.toFixed(2),
    tdsAmount: r.tdsAmount.toFixed(2),
    totalAmount: r.totalAmount.toFixed(2),
    netReceivable: net,
    status,
    receivedAmount: status === 'RECEIVED' ? net : '0.00',
    outstandingAmount: status === 'PENDING' ? net : '0.00',
    outstandingDays:
      status === 'PENDING'
        ? Math.max(
            0,
            (dateOnly(today).getTime() - r.invoiceDate.getTime()) / 86400000,
          )
        : null,
    payment: r.payment
      ? {
          receivedDate: isoDay(r.payment.receivedDate),
          utr: r.payment.utr,
          remarks: r.payment.remarks,
        }
      : null,
    updatedAt: r.updatedAt.toISOString(),
    cancelledAt: r.cancelledAt,
    cancellationReason: r.cancellationReason,
  };
}
@Injectable()
export class InvoiceService {
  constructor(private readonly repo: InvoiceRepository) {}
  private id(value: number) {
    if (!Number.isInteger(value) || value < 1 || value > 2147483647)
      throw new BadRequestException('Invalid invoice ID.');
    return value;
  }
  async list(q: InvoiceFilterDto) {
    const today = todayIndia();
    return (await this.repo.list(invoiceWhere(q))).map((row) =>
      presentInvoice(row, today),
    );
  }
  async one(id: number) {
    const r = await this.repo.one(this.id(id));
    if (!r) throw new NotFoundException('Invoice not found.');
    return presentInvoice(r);
  }
  private async write(operation: (tx: InvoiceTx) => Promise<InvoiceRow>) {
    try {
      return presentInvoice(await this.repo.write(operation));
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === 'P2002')
          throw new ConflictException(
            'Invoice number already used in this financial year or payment already recorded.',
          );
        if (e.code === 'P2034' || e.code === 'P2025')
          throw new ConflictException(
            'Invoice changed. Refresh and try again.',
          );
      }
      throw e;
    }
  }
  private async fields(tx: InvoiceTx, d: InvoiceDto, old?: InvoiceRow) {
    const invoiceDate = dateOnly(d.invoiceDate),
      billingMonth = dateOnly(d.billingMonth + '-01');
    const amounts = calculate(d.taxableAmount);
    const invoiceNumber = required(d.invoiceNumber, 'Invoice number');
    if (old?.payment) validateReceived(old.payment.receivedDate, invoiceDate);
    const numberKey = await tx.numberKey(invoiceNumber);
    if (Buffer.byteLength(numberKey) > 2000)
      throw new BadRequestException('Invoice number is too long.');
    if (old?.siteId !== d.siteId) {
      const site = await tx.site(d.siteId);
      if (!site) throw new NotFoundException('Site not found.');
      if (site.status !== 'ACTIVE')
        throw new ConflictException('Select an active site.');
    }
    let descriptionSnapshot: string;
    if (old && old.descriptionId === d.descriptionId)
      descriptionSnapshot = old.descriptionSnapshot;
    else {
      const desc = await tx.description(d.descriptionId);
      if (!desc) throw new NotFoundException('Description not found.');
      if (!desc.isActive)
        throw new ConflictException('Select an active description.');
      descriptionSnapshot = desc.name;
    }
    return {
      siteId: d.siteId,
      invoiceDate,
      billingMonth,
      financialYearStart: financialYear(invoiceDate),
      invoiceNumber,
      numberKey,
      descriptionId: d.descriptionId,
      descriptionSnapshot,
      remarks: clean(d.remarks),
      ...amounts,
    };
  }
  create(d: InvoiceDto, u: AuthenticatedUser) {
    return this.write(async (tx) =>
      tx.create({
        ...(await this.fields(tx, d)),
        createdById: u.id,
        updatedById: u.id,
      }),
    );
  }
  private change(
    id: number,
    version: string,
    action: Action,
    u: AuthenticatedUser,
    update: (
      tx: InvoiceTx,
      r: InvoiceRow,
    ) => Promise<Prisma.InvoiceUncheckedUpdateInput>,
  ) {
    this.id(id);
    return this.write(async (tx) => {
      const r = await tx.lock(id);
      if (!r) throw new NotFoundException('Invoice not found.');
      allow(action, u.role, !!r.cancelledAt, !!r.payment);
      if (version !== r.updatedAt.toISOString())
        throw new ConflictException('Invoice changed. Refresh before saving.');
      const changes = await update(tx, r);
      const updatedAt = new Date(
        Math.max(Date.now(), r.updatedAt.getTime() + 1),
      );
      const result = await tx.update(id, {
        ...changes,
        updatedById: u.id,
        updatedAt,
      });
      if (result.cancelledAt || result.payment) await tx.resolve(id);
      return result;
    });
  }
  edit(id: number, d: EditInvoiceDto, u: AuthenticatedUser) {
    return this.change(id, d.expectedUpdatedAt, 'edit', u, (tx, row) =>
      this.fields(tx, d, row),
    );
  }
  cancel(id: number, d: CancelInvoiceDto, u: AuthenticatedUser) {
    return this.change(id, d.expectedUpdatedAt, 'cancel', u, async () => ({
      cancelledAt: new Date(),
      cancelledById: u.id,
      cancellationReason: clean(d.reason),
    }));
  }
  receipt(id: number, d: ReceiptDto, u: AuthenticatedUser, correct: boolean) {
    return this.change(
      id,
      d.expectedUpdatedAt,
      correct ? 'correct' : 'receive',
      u,
      async (_, row) => {
        const receivedDate = dateOnly(d.receivedDate);
        validateReceived(receivedDate, row.invoiceDate);
        const values = {
          receivedDate,
          utr: correct && d.utr === undefined
            ? (row.payment?.utr ?? '')
            : (clean(d.utr) ?? ''),
          remarks: clean(d.remarks),
          updatedById: u.id,
        };
        return {
          payment: correct
            ? { update: values }
            : { create: { ...values, recordedById: u.id } },
        };
      },
    );
  }
}
