import { activePdf } from './pdf-visibility';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ComplianceDocumentType, ComplianceAlert } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { paymentTypes } from './compliance-dashboard.rules';
type Tx = Prisma.TransactionClient;
export type AlertItem = {
  siteId: number | null;
  type: ComplianceDocumentType;
  statutoryMonth: Date;
  dueDate: Date;
  kind: ComplianceAlert;
  eventKey: string;
};
@Injectable()
export class ComplianceDashboardRepository {
  constructor(private readonly db: PrismaService) {}
  async view(tx: Tx, month: Date, siteId?: number) {
    const setting = await tx.complianceSetting.findFirst({
      where: { key: 'DEADLINES', effectiveFrom: { lte: month } },
      orderBy: { effectiveFrom: 'desc' },
    });
    const sites = await tx.site.findMany({
      where: { id: siteId },
      select: { id: true, siteName: true, status: true },
      orderBy: { siteName: 'asc' },
    });
    const checklist = await tx.complianceChecklist.findMany({
      where: { siteId, effectiveFrom: { lte: month } },
      orderBy: { effectiveFrom: 'desc' },
      distinct: ['siteId', 'itemCode'],
      select: { siteId: true, itemCode: true, requirement: true },
    });
    const documents = await tx.complianceDocument.findMany({
      where: {
        salaryMonth: month,
        ...(siteId ? { OR: [{ siteId }, { siteId: null }] } : {}),
      },
      select: {
        id: true,
        type: true,
        siteId: true,
        state: true,
        statutoryMonth: true,
        dueDate: true,
        updatedAt: true,
        _count: { select: { files: { where: activePdf } } },
      },
    });
    return { setting, sites, checklist, documents };
  }
  dashboard(
    month: Date,
    start: Date,
    types: ComplianceDocumentType[],
    siteId?: number,
  ) {
    return this.db.$transaction(
      async (tx) => {
        const inputs = await this.view(tx, month, siteId);
        const payments = await tx.compliancePayment.findMany({
          where: {
            state: 'CONFIRMED',
            paidOn: { not: null },
            file: { ...activePdf },
            document: {
              type: { in: paymentTypes },
              siteId: null,
              salaryMonth: { gte: start, lte: month },
            },
          },
          select: {
            amount: true,
            document: { select: { type: true, salaryMonth: true } },
          },
        });
        const recent = await tx.complianceDocumentFile.findMany({
          where: {
            ...activePdf,
            document: {
              salaryMonth: month,
              type: { in: types },
              ...(siteId ? { OR: [{ siteId }, { siteId: null }] } : {}),
            },
          },
          orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
          take: 10,
          select: {
            id: true,
            originalName: true,
            uploadedAt: true,
            kind: true,
            version: true,
            document: {
              select: { id: true, type: true, siteId: true, state: true },
            },
          },
        });
        const reconciliations = await tx.complianceReconciliation.findMany({
          where: {
            document: { salaryMonth: month, type: { in: types }, siteId },
          },
          orderBy: { id: 'desc' },
          distinct: ['documentId'],
          select: {
            id: true,
            documentId: true,
            sourceFileIds: true,
            summary: true,
            payrollRun: { select: { status: true } },
            document: {
              select: {
                type: true,
                siteId: true,
                state: true,
                files: {
                  where: { ...activePdf },
                  orderBy: { id: 'asc' },
                  select: { id: true },
                },
              },
            },
          },
        });
        return { inputs, payments, recent, reconciliations };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  sync(
    userId: number,
    month: Date,
    build: (
      input: Awaited<ReturnType<ComplianceDashboardRepository['view']>>,
    ) => AlertItem[],
  ) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(8125,1)`;
        const inputs = await this.view(tx, month);
        const alerts = build(inputs);
        const required = new Map(
          alerts.map((a) => [a.type + '/' + a.siteId, a]),
        );
        const missing = [...required.values()].filter(
          (a) =>
            !inputs.documents.some(
              (d) => d.type === a.type && d.siteId === a.siteId,
            ),
        );
        if (missing.length)
          await tx.complianceDocument.createMany({
            data: missing.map((a) => ({
              type: a.type,
              siteId: a.siteId,
              salaryMonth: month,
              statutoryMonth: a.statutoryMonth,
              dueDate: a.dueDate,
            })),
            skipDuplicates: true,
          });
        const docs = await tx.complianceDocument.findMany({
          where: { salaryMonth: month },
          select: { id: true, type: true, siteId: true },
        });
        const keys = new Map(docs.map((d) => [d.type + '/' + d.siteId, d.id]));
        const active = await tx.complianceNotification.findMany({
          where: { userId, resolvedAt: null, document: { salaryMonth: month } },
          select: { id: true, eventKey: true },
        });
        const wanted = new Set(alerts.map((a) => a.eventKey));
        const obsolete = active
          .filter((a) => !wanted.has(a.eventKey))
          .map((a) => a.id);
        if (obsolete.length)
          await tx.complianceNotification.updateMany({
            where: { userId, id: { in: obsolete } },
            data: { resolvedAt: new Date() },
          });
        if (alerts.length) {
          const eventKeys = [...wanted];
          await tx.complianceNotification.updateMany({
            where: {
              userId,
              eventKey: { in: eventKeys },
              resolvedAt: { not: null },
            },
            data: { resolvedAt: null, readAt: null },
          });
          await tx.complianceNotification.createMany({
            data: alerts.map((a) => ({
              userId,
              documentId: keys.get(a.type + '/' + a.siteId)!,
              kind: a.kind,
              eventKey: a.eventKey,
            })),
            skipDuplicates: true,
          });
        }
      },
      { timeout: 15000 },
    );
  }
  list(userId: number) {
    const where = { userId, resolvedAt: null };
    return this.db.$transaction([
      this.db.complianceNotification.count({
        where: { ...where, readAt: null },
      }),
      this.db.complianceNotification.findMany({
        where,
        orderBy: [{ readAt: { sort: 'asc', nulls: 'first' } }, { id: 'desc' }],
        take: 100,
        select: {
          id: true,
          kind: true,
          createdAt: true,
          readAt: true,
          document: {
            select: {
              id: true,
              siteId: true,
              site: { select: { siteName: true } },
              type: true,
              dueDate: true,
              salaryMonth: true,
              state: true,
            },
          },
        },
      }),
    ]);
  }
  mark(userId: number, id?: number) {
    return this.db.complianceNotification.updateMany({
      where: { userId, id, resolvedAt: null, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
