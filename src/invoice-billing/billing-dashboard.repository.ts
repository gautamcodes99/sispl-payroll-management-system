import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { cutoff } from './billing-dashboard.rules';

@Injectable()
export class BillingDashboardRepository {
  constructor(private readonly db: PrismaService) {}
  private async threshold(tx: Prisma.TransactionClient, today: string) {
    const s = await tx.billingSetting.findUnique({ where: { id: 1 } });
    return s ? cutoff(s.remindersEnabled, s.reminderDays, today) : null;
  }
  async sync(userId: number, today: string) {
    await this.db.$transaction(async (tx) => {
      // Serialize refreshes for one inbox. Lock eligible invoices before inserting
      // so a concurrent payment/cancellation also resolves a just-created reminder.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR NO KEY UPDATE`;
      const limit = await this.threshold(tx, today);
      if (!limit) {
        await tx.invoiceNotification.updateMany({
          where: { userId, resolvedAt: null },
          data: { resolvedAt: new Date() },
        });
        return;
      }
      await tx.$executeRaw`
 WITH eligible AS (
 SELECT i.id FROM "Invoice" i
 WHERE i."cancelledAt" IS NULL AND i."invoiceDate"<=${limit}::date
 AND NOT EXISTS(SELECT 1 FROM "InvoicePayment" p WHERE p."invoiceId"=i.id)
 ORDER BY i.id FOR SHARE OF i
 )
 INSERT INTO "InvoiceNotification" ("userId","invoiceId")
 SELECT ${userId}::int,id FROM eligible
 ON CONFLICT ("userId","invoiceId") DO UPDATE
 SET "resolvedAt"=NULL,"readAt"=NULL,"createdAt"=CURRENT_TIMESTAMP
 WHERE "InvoiceNotification"."resolvedAt" IS NOT NULL`;
      await tx.$executeRaw`
 UPDATE "InvoiceNotification" n SET "resolvedAt"=CURRENT_TIMESTAMP
 WHERE n."userId"=${userId} AND n."resolvedAt" IS NULL
 AND NOT EXISTS(SELECT 1 FROM "Invoice" i WHERE i.id=n."invoiceId" AND i."cancelledAt" IS NULL
 AND i."invoiceDate"<=${limit}::date AND NOT EXISTS(SELECT 1 FROM "InvoicePayment" p WHERE p."invoiceId"=i.id))`;
    });
  }
  list(userId: number, today: string) {
    return this.db.$transaction(
      async (tx) => {
        const limit = await this.threshold(tx, today);
        if (!limit) return [];
        return tx.invoiceNotification.findMany({
          where: {
            userId,
            resolvedAt: null,
            invoice: {
              cancelledAt: null,
              payment: { is: null },
              invoiceDate: { lte: new Date(limit) },
            },
          },
          orderBy: [{ invoice: { invoiceDate: 'asc' } }, { id: 'desc' }],
          select: {
            id: true,
            readAt: true,
            createdAt: true,
            invoice: {
              select: {
                id: true,
                siteId: true,
                site: { select: { siteName: true } },
                invoiceNumber: true,
                invoiceDate: true,
                billingMonth: true,
                netReceivable: true,
              },
            },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  mark(userId: number, today: string, id?: number) {
    return this.db.$transaction(async (tx) => {
      const limit = await this.threshold(tx, today);
      if (!limit) return id === undefined;
      const where: Prisma.InvoiceNotificationWhereInput = {
        userId,
        id,
        resolvedAt: null,
        invoice: {
          cancelledAt: null,
          payment: { is: null },
          invoiceDate: { lte: new Date(limit) },
        },
      };
      const result = await tx.invoiceNotification.updateMany({
        where: { ...where, readAt: null },
        data: { readAt: new Date() },
      });
      return (
        id === undefined ||
        result.count > 0 ||
        !!(await tx.invoiceNotification.findFirst({
          where,
          select: { id: true },
        }))
      );
    });
  }
}
