import { activePdf } from './pdf-visibility';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
type Tx = Prisma.TransactionClient;
@Injectable()
export class EcrReviewRepository {
  constructor(private readonly db: PrismaService) {}
  async load(id: number, tx: Tx = this.db) {
    const document = await tx.complianceDocument.findUnique({
      where: { id },
      select: {
        id: true,
        siteId: true,
        site: { select: { siteName: true } },
        type: true,
        state: true,
        salaryMonth: true,
        files: {
          where: { ...activePdf },
          orderBy: { version: 'asc' },
          select: {
            id: true,
            sha256: true,
            storageKey: true,
            originalName: true,
            kind: true,
            version: true,
            confirmedData: true,
            extractedData: true,
          },
        },
      },
    });
    const profile = await tx.companyProfile.findUnique({
      where: { id: 1 },
      select: {
        companyName: true,
        pfEstablishmentCode: true,
        esicEmployerCode: true,
      },
    });
    return { document, profile };
  }
  payroll(siteId: number, salaryMonth: Date) {
    return this.db.payrollRun.findFirst({
      where: { siteId, salaryMonth, status: { in: ['FINALIZED', 'UNLOCKED'] } },
      orderBy: { version: 'desc' },
      select: { status: true },
    });
  }
  async lockProfile(tx: Tx) {
    await tx.$queryRaw`SELECT "id" FROM "CompanyProfile" WHERE "id"=1 FOR SHARE`;
  }
  locked<T>(fn: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(8125, 1)`;
        await this.lockProfile(tx);
        return fn(tx);
      },
      { timeout: 15000 },
    );
  }
  async save(
    tx: Tx,
    documentId: number,
    fileId: number,
    confirmedData: Prisma.InputJsonObject,
    version: string,
    reviewedById: number,
  ) {
    await tx.complianceDocumentFile.update({
      where: { id: fileId },
      data: { confirmedData },
    });
    await tx.complianceVerification.create({
      data: {
        documentId,
        fileId,
        reviewedById,
        state: 'REVIEW_REQUIRED',
        remarks:
          'ECR extraction confirmed. Payroll comparison remains separate.',
        evidence: { action: 'ECR_ROWS_CONFIRMED', version },
      },
    });
  }
}
