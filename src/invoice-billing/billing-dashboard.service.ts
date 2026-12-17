import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvoiceRepository } from './invoice.repository';
import { invoiceWhere, presentInvoice } from './invoice.service';
import type { InvoiceFilterDto } from './invoice.dto';
import { dateOnly, isoDay, todayIndia } from './invoice.rules';
import { dashboard } from './billing-dashboard.rules';
import { BillingDashboardRepository } from './billing-dashboard.repository';
@Injectable()
export class BillingDashboardService {
  constructor(
    private readonly invoices: InvoiceRepository,
    private readonly repo: BillingDashboardRepository,
  ) {}
  async get(q: InvoiceFilterDto) {
    const today = todayIndia();
    if (q.status === 'CANCELLED') return dashboard([], today);
    const rows = await this.invoices.list({
      ...invoiceWhere(q),
      cancelledAt: null,
    });
    return dashboard(
      rows.map((r) => presentInvoice(r, today)),
      today,
    );
  }
  async inbox(userId: number, refresh = false) {
    const today = todayIndia();
    if (refresh) await this.repo.sync(userId, today);
    const rows = await this.repo.list(userId, today);
    const items = rows.map(({ id, readAt, createdAt, invoice: i }) => ({
      id,
      readAt,
      createdAt,
      invoiceId: i.id,
      invoiceNumber: i.invoiceNumber,
      siteId: i.siteId,
      siteName: i.site.siteName,
      billingMonth: isoDay(i.billingMonth).slice(0, 7),
      invoiceDate: isoDay(i.invoiceDate),
      outstandingAmount: i.netReceivable.toFixed(2),
      outstandingDays:
        (dateOnly(today).getTime() - i.invoiceDate.getTime()) / 86400000,
    }));
    return { items, unread: items.filter((x) => !x.readAt).length };
  }
  async mark(userId: number, id?: number) {
    if (
      id !== undefined &&
      (!Number.isInteger(id) || id < 1 || id > 2147483647)
    )
      throw new BadRequestException('Invalid notification ID.');
    if (!(await this.repo.mark(userId, todayIndia(), id)))
      throw new NotFoundException('Reminder not found.');
    return { read: true };
  }
}
