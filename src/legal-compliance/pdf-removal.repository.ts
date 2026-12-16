import { Injectable } from '@nestjs/common';
import type { Prisma, ComplianceState } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { activePdf, removal, visiblePdf } from './pdf-visibility';
type Tx = Prisma.TransactionClient;
const markers = {
  where: {
    OR: [
      removal,
      { evidence: { path: ['action'], equals: 'PDF_PURGE_REQUESTED' } },
    ],
  },
  orderBy: { id: 'desc' },
  select: { id: true, evidence: true, reviewedAt: true, reviewedById: true },
} satisfies Prisma.ComplianceVerificationFindManyArgs;
const meta = {
  id: true,
  documentId: true,
  originalName: true,
  version: true,
  kind: true,
  replacesId: true,
  reviews: markers,
  document: {
    select: {
      type: true,
      siteId: true,
      salaryMonth: true,
      state: true,
      site: { select: { siteName: true } },
    },
  },
} as const;
@Injectable()
export class PdfRemovalRepository {
  constructor(private readonly db: PrismaService) {}
  actor(id: number, tx: Tx = this.db) {
    return tx.user.findUnique({
      where: { id },
      select: { status: true, role: true },
    });
  }
  list(salaryMonth: Date, siteId?: number) {
    return this.db.complianceDocumentFile.findMany({
      where: {
        reviews: { some: removal },
        document: {
          salaryMonth,
          ...(siteId ? { OR: [{ siteId }, { siteId: null }] } : {}),
        },
      },
      select: meta,
      orderBy: { id: 'desc' },
    });
  }
  locked<T>(fn: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(8125,1)`;
        return fn(tx);
      },
      { timeout: 20000 },
    );
  }
  file(tx: Tx, id: number) {
    return tx.complianceDocumentFile.findUnique({
      where: { id },
      select: {
        ...meta,
        storageKey: true,
        sha256: true,
        state: true,
        _count: { select: { payments: true, revisions: true } },
      },
    });
  }
  async links(tx: Tx, id: number) {
    const [run, partner, verified] = await Promise.all([
      tx.complianceReconciliation.findFirst({
        where: { sourceFileIds: { has: id } },
        select: { id: true },
      }),
      tx.compliancePayment.findFirst({
        where: { details: { path: ['matchedId'], equals: id } },
        select: { id: true },
      }),
      tx.complianceVerification.findFirst({
        where: {
          OR: [
            {
              fileId: id,
              state: { in: ['COMPLETED', 'COMPLETED_WITH_REMARKS'] },
            },
            { evidence: { path: ['matchedId'], equals: id } },
          ],
        },
        select: { id: true },
      }),
    ]);
    return !!(run || partner || verified);
  }
  duplicate(tx: Tx, sha256: string) {
    return tx.complianceDocumentFile.findFirst({
      where: { sha256, ...visiblePdf },
      select: { id: true },
    });
  }
  record(
    tx: Tx,
    f: {
      id: number;
      documentId: number;
      version: number;
      sha256: string;
      document: { state: ComplianceState };
    },
    user: number,
    action: string,
    linked: boolean,
    archiveId?: number,
  ) {
    return tx.complianceVerification.create({
      data: {
        documentId: f.documentId,
        fileId: linked ? f.id : null,
        reviewedById: user,
        state: f.document.state,
        remarks: action,
        evidence: {
          action,
          fileId: f.id,
          version: f.version,
          sha256: f.sha256,
          archiveId: archiveId ?? null,
        },
      },
    });
  }
  close(tx: Tx, id: number) {
    return tx.complianceVerification.update({
      where: { id },
      data: { fileId: null },
    });
  }
  async verifiedPayments(tx: Tx, salaryMonth: Date) {
    const rows = await tx.compliancePayment.findMany({
      where: { state: 'CONFIRMED', document: { salaryMonth } },
      select: {
        id: true,
        fileId: true,
        transactionKey: true,
        amount: true,
        paidOn: true,
        details: true,
        challanNumber: true,
        bankReference: true,
        isPartial: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((row) => JSON.stringify(row));
  }
  remaining(tx: Tx, documentId: number) {
    return tx.complianceDocumentFile.findMany({
      where: { documentId, ...activePdf },
      select: { state: true },
    });
  }
  setState(tx: Tx, id: number, state: ComplianceState) {
    return tx.complianceDocument.update({ where: { id }, data: { state } });
  }
  async erase(tx: Tx, id: number) {
    // Preserve review identity and attribution when removing the file FK.
    const logs = await tx.complianceVerification.findMany({
      where: { fileId: id },
      select: { id: true, evidence: true },
    });
    for (const log of logs) {
      const info = log.evidence;
      const evidence =
        info && typeof info === 'object' && !Array.isArray(info)
          ? { ...info, fileId: id }
          : { previous: info, fileId: id };
      await tx.complianceVerification.update({
        where: { id: log.id },
        data: { fileId: null, evidence: evidence as Prisma.InputJsonObject },
      });
    }
    await tx.complianceDocumentFile.delete({ where: { id } });
  }
}
