import { activePdf } from './pdf-visibility';
import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ComplianceDocumentType, ComplianceState } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { iso } from './compliance.rules';
import { evidenceTypes } from './payment.rules';
import type { Decision, Evidence, Source } from './payment.rules';
type Tx = Prisma.TransactionClient;

@Injectable()
export class PaymentRepository {
  constructor(private readonly db: PrismaService) {}
  async active(
    tx: Tx,
    salaryMonth: Date,
    types: ComplianceDocumentType[],
  ): Promise<Source[]> {
    const files = await tx.complianceDocumentFile.findMany({
      where: {
        document: { siteId: null, salaryMonth, type: { in: types } },
        ...activePdf,
      },
      select: {
        id: true,
        documentId: true,
        state: true,
        extractedData: true,
        payments: {
          where: { state: 'CONFIRMED' },
          select: { transactionKey: true, details: true },
        },
        document: { select: { type: true, statutoryMonth: true } },
      },
    });
    return files.map((f) => ({
      id: f.id,
      documentId: f.documentId,
      state: f.state,
      type: f.document.type,
      month: iso(f.document.statutoryMonth).slice(0, 7),
      manual: f.payments.some(
        (p) =>
          (p.details as { reason?: string } | null)?.reason ===
          'MANUAL_VERIFICATION',
      ),
      hasPayment: f.payments.length > 0,
      data: (f.extractedData ?? {}) as Evidence,
    }));
  }
  async history(salaryMonth: Date) {
    return this.db.complianceDocument.findMany({
      where: { salaryMonth, siteId: null, type: { in: evidenceTypes } },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        type: true,
        state: true,
        statutoryMonth: true,
        files: {
          where: { ...activePdf },
          orderBy: { version: 'asc' },
          select: {
            id: true,
            version: true,
            state: true,
            referenceNumber: true,
            originalName: true,
            extractedData: true,
            reviews: {
              orderBy: { id: 'desc' },
              take: 1,
              select: {
                state: true,
                remarks: true,
                reviewedAt: true,
                evidence: true,
              },
            },
            payments: {
              select: {
                id: true,
                amount: true,
                state: true,
                paidOn: true,
                bankReference: true,
                challanNumber: true,
                isPartial: true,
              },
            },
          },
        },
      },
    });
  }
  async write(
    tx: Tx,
    f: Source,
    d: Decision,
    state: ComplianceState,
    userId: number,
    remarks?: string,
  ) {
    const evidence = { reason: d.reason, matchedId: d.matchedId ?? null };
    if (d.payment) {
      const linked = await tx.compliancePayment.findFirst({
        where: {
          fileId: f.id,
          transactionKey: { not: d.payment.transactionKey },
        },
      });
      if (linked)
        throw new ConflictException(
          'A payment is already linked to this file. Upload a revision.',
        );
      const existing = await tx.compliancePayment.findUnique({
        where: { transactionKey: d.payment.transactionKey },
        select: {
          fileId: true,
          documentId: true,
          file: { select: { revisions: { select: { id: true } } } },
        },
      });
      if (
        existing &&
        (existing.documentId !== f.documentId ||
          (existing.fileId !== f.id && !existing.file.revisions.length))
      )
        throw new ConflictException(
          'Payment reference already linked to another receipt.',
        );
      const fields = {
        ...d.payment,
        documentId: f.documentId,
        fileId: f.id,
        state: 'CONFIRMED' as const,
        details: evidence,
      };
      await tx.compliancePayment.upsert({
        where: { transactionKey: d.payment.transactionKey },
        create: fields,
        update: fields,
      });
    } else {
      await tx.compliancePayment.updateMany({
        where: { fileId: f.id, state: 'CONFIRMED' },
        data: { state: 'UNVERIFIED' },
      });
    }
    await tx.complianceDocumentFile.update({
      where: { id: f.id },
      data: { state },
    });
    await tx.complianceVerification.create({
      data: {
        documentId: f.documentId,
        fileId: f.id,
        reviewedById: userId,
        state,
        remarks,
        evidence: {
          ...evidence,
          transaction: d.payment
            ? { ...d.payment, paidOn: iso(d.payment.paidOn) }
            : null,
        },
      },
    });
  }
  async setState(tx: Tx, documentId: number, state: ComplianceState) {
    await tx.complianceDocument.update({
      where: { id: documentId },
      data: { state },
    });
  }

  review<T>(fn: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(8125,1)`;
      return fn(tx);
    });
  }
  async find(tx: Tx, fileId: number) {
    return tx.complianceDocumentFile.findFirst({
      where: { id: fileId, ...activePdf },
      select: {
        id: true,
        document: { select: { salaryMonth: true, type: true, siteId: true } },
      },
    });
  }
}
