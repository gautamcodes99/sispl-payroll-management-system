import { activePdf } from './pdf-visibility';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { Comparison } from './reconciliation.rules';

@Injectable()
export class ReconciliationRepository {
  constructor(private readonly db: PrismaService) {}
  document(id: number) {
    return this.db.complianceDocument.findUnique({
      where: { id },
      select: {
        id: true,
        type: true,
        siteId: true,
        salaryMonth: true,
        state: true,
        files: {
          where: { ...activePdf },
          select: { id: true, confirmedData: true, sha256: true },
          orderBy: { id: 'asc' },
        },
      },
    });
  }
  snapshots(payrollRunId: number) {
    return this.db.payrollEmployeeSnapshot.findMany({
      where: { payrollRunId },
      select: { id: true, employeeId: true },
    });
  }
  history(documentId: number) {
    return this.db.complianceReconciliation.findMany({
      where: { documentId },
      orderBy: { id: 'desc' },
      take: 50,
      select: {
        id: true,
        sourceFileIds: true,
        summary: true,
        createdAt: true,
        payrollRunId: true,
        createdById: true,
      },
    });
  }
  detail(id: number) {
    return this.db.complianceReconciliation.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { id: 'asc' },
          include: { reviews: { orderBy: { id: 'desc' } } },
        },
        payrollRun: { select: { status: true, version: true } },
      },
    });
  }
  async transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(8125,1)`;
        return fn(tx);
      },
      { timeout: 20000 },
    );
  }
  async current(
    tx: Prisma.TransactionClient,
    documentId: number,
    siteId: number,
    salaryMonth: Date,
  ) {
    const run = await tx.payrollRun.findFirst({
      where: { siteId, salaryMonth, status: { in: ['FINALIZED', 'UNLOCKED'] } },
      orderBy: { version: 'desc' },
      select: { id: true, status: true },
    });
    const files = await tx.complianceDocumentFile.findMany({
      where: { documentId, ...activePdf },
      orderBy: { id: 'asc' },
      select: { id: true, confirmedData: true, sha256: true },
    });
    const latest = await tx.complianceReconciliation.findFirst({
      where: { documentId },
      orderBy: { id: 'desc' },
      select: { id: true, summary: true },
    });
    return { run, files, latest };
  }
  async persist(
    tx: Prisma.TransactionClient,
    data: Prisma.ComplianceReconciliationUncheckedCreateInput,
    items: Comparison[],
  ) {
    const record = await tx.complianceReconciliation.create({ data });
    for (let offset = 0; offset < items.length; offset += 500) {
      await tx.complianceReconciliationItem.createMany({
        data: items.slice(offset, offset + 500).map((i) => ({
          reconciliationId: record.id,
          snapshotId: i.expected?.snapshotId,
          identifier: i.identifier,
          result: i.result,
          expected: i.expected ?? Prisma.DbNull,
          reported: i.reported ?? Prisma.DbNull,
          differences: i.differences,
        })),
      });
    }
    return record;
  }
  async accept(
    tx: Prisma.TransactionClient,
    documentId: number,
    ids: number[],
    reviewedById: number,
    remarks: string,
  ) {
    return tx.complianceVerification.createMany({
      data: ids.map((itemId) => ({
        documentId,
        itemId,
        reviewedById,
        remarks,
        state: 'COMPLETED_WITH_REMARKS',
      })),
    });
  }
  async reviewed(tx: Prisma.TransactionClient, id: number) {
    return tx.complianceReconciliationItem.findMany({
      where: {
        reconciliationId: id,
        result: { not: 'MATCHED' },
        reviews: { none: { state: 'COMPLETED_WITH_REMARKS' } },
      },
      select: { id: true },
    });
  }
  async decision(
    tx: Prisma.TransactionClient,
    documentId: number,
    state: 'REVIEW_REQUIRED' | 'COMPLETED' | 'COMPLETED_WITH_REMARKS',
    reviewedById: number,
    runId: number,
    remarks?: string,
  ) {
    await tx.complianceDocument.update({
      where: { id: documentId },
      data: { state },
    });
    await tx.complianceVerification.create({
      data: {
        documentId,
        state,
        reviewedById,
        remarks,
        evidence: { reconciliationId: runId },
      },
    });
  }
}
