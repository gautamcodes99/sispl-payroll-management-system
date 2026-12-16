import { visiblePdf, activePdf } from './pdf-visibility';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { UploadItemDto } from './document.dto';
const publicFields = {
  id: true,
  documentId: true,
  kind: true,
  version: true,
  replacesId: true,
  originalName: true,
  state: true,
  uploadedAt: true,
  uploadedById: true,
  remarks: true,
  byteSize: true,
} as const;
import type { assess } from './extraction';
export type Incoming = {
  analysis: ReturnType<typeof assess>;
  item: UploadItemDto;
  sha256: string;
  originalName: string;
  byteSize: number;
  salaryMonth: Date;
  statutoryMonth: Date;
  dueDate: Date;
  storageKey: string;
};
@Injectable()
export class DocumentRepository {
  constructor(private readonly db: PrismaService) {}
  profile() {
    return this.db.companyProfile.findUnique({
      where: { id: 1 },
      select: {
        pfEstablishmentCode: true,
        esicEmployerCode: true,
        gstin: true,
        ptaxRegistrationNumber: true,
        mlwfRegistrationNumber: true,
      },
    });
  }
  duplicates(hashes: string[]) {
    return this.db.complianceDocumentFile.findMany({
      where: { ...visiblePdf, sha256: { in: hashes } },
      select: { sha256: true, id: true, documentId: true },
    });
  }
  history(id: number) {
    return this.db.complianceDocument.findUnique({
      where: { id },
      select: {
        id: true,
        type: true,
        salaryMonth: true,
        statutoryMonth: true,
        siteId: true,
        state: true,
        files: { where: visiblePdf, select: { ...publicFields, _count: { select: { revisions: true } } }, orderBy: { version: 'desc' } },
      },
    });
  }
  download(id: number) {
    return this.db.complianceDocumentFile.findFirst({
      where: { id, ...visiblePdf },
      select: { storageKey: true, sha256: true },
    });
  }
  stored(keys: string[]) {
    return this.db.complianceDocumentFile.findMany({
      where: { storageKey: { in: keys } },
      select: { storageKey: true },
    });
  }
  async save(
    rows: Incoming[],
    userId: number,
    validate: (
      row: Incoming,
      duplicate: boolean,
      target: boolean,
      inactive: boolean,
    ) => void,
    settle: (
      tx: Prisma.TransactionClient,
    ) => Promise<
      Map<
        number,
        Prisma.ComplianceDocumentFileGetPayload<{
          select: typeof publicFields;
        }>['state']
      >
    >,
  ) {
    return this.db.$transaction(
      async (tx) => {
        // Serialize only this module's short metadata writes, never PDF processing.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(8125, 1)`;
        const pending: Prisma.ComplianceDocumentFileGetPayload<{
          select: typeof publicFields;
        }>[] = [];
        for (const row of rows) {
          const {
            item,
            sha256,
            salaryMonth,
            statutoryMonth,
            dueDate,
            originalName,
            storageKey,
            byteSize,
          } = row;
          const where = {
            siteId: item.siteId ?? null,
            type: item.type,
            salaryMonth,
          };
          const doc = await tx.complianceDocument.findFirst({
            where,
            select: { id: true, state: true },
          });
          const duplicate = await tx.complianceDocumentFile.findFirst({
            where: { ...visiblePdf, sha256 },
            select: { id: true },
          });
          const latest = doc
            ? await tx.complianceDocumentFile.findFirst({
                where: { documentId: doc.id },
                orderBy: { version: 'desc' },
                select: { version: true },
              })
            : null;
          const target =
            item.replacesId && doc
              ? await tx.complianceDocumentFile.findFirst({
                  where: {
                    id: item.replacesId,
                    documentId: doc.id,
                    ...activePdf,
                  },
                  select: { id: true },
                })
              : null;
          validate(row, !!duplicate, !!target, doc?.state === 'NOT_APPLICABLE');
          const current = doc
            ? await tx.complianceDocument.update({
                where: { id: doc.id },
                data: { state: 'REVIEW_REQUIRED' },
              })
            : await tx.complianceDocument.create({
                data: {
                  ...where,
                  statutoryMonth,
                  dueDate,
                  state: 'REVIEW_REQUIRED',
                },
              });
          const saved = await tx.complianceDocumentFile.create({
            data: {
              documentId: current.id,
              kind: item.kind,
              version: (latest?.version ?? 0) + 1,
              replacesId: item.replacesId,
              ...row.analysis,
              originalName,
              storageKey,
              mimeType: 'application/pdf',
              byteSize,
              sha256,
              remarks: item.remarks?.trim() || null,
              uploadedById: userId,
              state: 'REVIEW_REQUIRED',
            },
            select: publicFields,
          });
          pending.push(saved);
        }
        const states = await settle(tx);
        return pending.map((row) => ({
          ...row,
          state: states.get(row.id) ?? row.state,
        }));
      },
      { timeout: 15000 },
    );
  }
}
