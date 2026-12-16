import {
  Injectable,
  ForbiddenException,
  ConflictException,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma, ComplianceState } from '@prisma/client';
import { PdfRemovalRepository } from './pdf-removal.repository';
import { DocumentStorage } from './document.storage';
import type { ScopeDto } from './compliance.dto';
import { monthDate, iso } from './compliance.rules';
import { PaymentService } from './payment.service';
type File = NonNullable<Awaited<ReturnType<PdfRemovalRepository['file']>>>;
type Mode = 'archive' | 'restore' | 'purge';
type Request = {
  version: number;
  confirmed: boolean;
  archiveId?: number;
  phrase?: string;
};
const marker = (f: Pick<File, 'reviews'>, action: string) =>
  f.reviews.find(
    (r) => (r.evidence as { action?: string } | null)?.action === action,
  );
export function remainingState(
  files: { state: ComplianceState }[],
): ComplianceState {
  if (!files.length) return 'PENDING';
  if (
    files.some(
      (f) => !['COMPLETED', 'COMPLETED_WITH_REMARKS'].includes(f.state),
    )
  )
    return 'REVIEW_REQUIRED';
  return files.some((f) => f.state === 'COMPLETED_WITH_REMARKS')
    ? 'COMPLETED_WITH_REMARKS'
    : 'COMPLETED';
}
export function validateRemoval(
  f: File,
  mode: Mode,
  request: Request,
  linked: boolean,
) {
  const archived = marker(f, 'PDF_ARCHIVED');
  if (f.version !== request.version || f._count.revisions)
    throw new ConflictException(
      'This version was replaced or changed. Refresh history.',
    );
  if (
    mode === 'archive'
      ? !!archived
      : !archived || request.archiveId !== archived.id
  )
    throw new ConflictException('The PDF status changed. Refresh the list.');
  if (mode !== 'purge' && marker(f, 'PDF_PURGE_REQUESTED'))
    throw new ConflictException('Permanent removal is already in progress.');
  if (mode === 'purge' && f.replacesId !== null)
    throw new ConflictException(
      'Keep this file to preserve its revision history.',
    );
  if (
    linked ||
    f._count.payments ||
    ['COMPLETED', 'COMPLETED_WITH_REMARKS'].includes(f.state)
  )
    throw new ConflictException(
      'This PDF is linked to verification, payment or reconciliation history.',
    );
  if (
    mode !== 'purge' &&
    (f.document.state === 'NOT_APPLICABLE' ||
      ['COMPLETED', 'COMPLETED_WITH_REMARKS'].includes(f.document.state))
  )
    throw new ConflictException('This document is closed or not applicable.');
}
@Injectable()
export class PdfRemovalService {
  constructor(
    private readonly repo: PdfRemovalRepository,
    private readonly storage: DocumentStorage,
    private readonly payments: PaymentService,
  ) {}
  private async role(userId: number, tx?: Prisma.TransactionClient) {
    const u = await this.repo.actor(userId, tx);
    if (
      !u ||
      u.status !== 'ACTIVE' ||
      (u.role !== 'SUPER_ADMIN' && u.role !== 'ADMIN_HR')
    )
      throw new ForbiddenException();
    return u.role;
  }
  async list(q: ScopeDto, userId: number) {
    const admin = (await this.role(userId)) === 'SUPER_ADMIN';
    const files = await this.repo.list(monthDate(q.month), q.siteId);
    return files
      .filter((f) => marker(f, 'PDF_ARCHIVED'))
      .map((f) => {
        const a = marker(f, 'PDF_ARCHIVED')!;
        return {
          id: f.id,
          version: f.version,
          archiveId: a.id,
          deletedAt: a.reviewedAt,
          deletedBy: a.reviewedById,
          filename: f.originalName,
          type: f.document.type,
          kind: f.kind,
          site: f.document.site?.siteName ?? 'Company',
          month: iso(f.document.salaryMonth).slice(0, 7),
          purging: !!marker(f, 'PDF_PURGE_REQUESTED'),
          canPurge: admin && f.replacesId === null,
        };
      });
  }
  async change(id: number, userId: number, mode: Mode, request: Request) {
    if (
      request.confirmed !== true ||
      (mode === 'purge' && request.phrase !== 'DELETE')
    )
      throw new BadRequestException('Explicit confirmation is required.');
    const inspect = async (tx: Prisma.TransactionClient) => {
      const role = await this.role(userId, tx);
      if (mode === 'purge' && role !== 'SUPER_ADMIN')
        throw new ForbiddenException();
      const f = await this.repo.file(tx, id);
      if (!f) throw new NotFoundException('PDF not found.');
      validateRemoval(f, mode, request, await this.repo.links(tx, id));
      return f;
    };
    if (mode === 'purge') {
      // Commit intent first. On interruption only the same archived version
      // can retry. It cannot be restored between unlink and metadata cleanup.
      await this.repo.locked(async (tx) => {
        const f = await inspect(tx);
        if (!marker(f, 'PDF_PURGE_REQUESTED')) {
          await this.storage.read(f.storageKey, f.sha256);
          await this.repo.record(
            tx,
            f,
            userId,
            'PDF_PURGE_REQUESTED',
            true,
            request.archiveId,
          );
        }
      });
      return this.repo.locked(async (tx) => {
        const f = await inspect(tx);
        if (!marker(f, 'PDF_PURGE_REQUESTED'))
          throw new ConflictException('Refresh the deleted files list.');
        await this.repo.record(
          tx,
          f,
          userId,
          'PDF_PURGED',
          false,
          request.archiveId,
        );
        await this.repo.erase(tx, id);
        try {
          await this.storage.purge(f.storageKey, f.sha256);
        } catch {
          throw new ServiceUnavailableException(
            'Permanent removal incomplete. Check storage and retry from Deleted PDFs.',
          );
        }
        return { id, mode };
      });
    }
    return this.repo.locked(async (tx) => {
      const f = await inspect(tx);
      if (mode === 'archive') {
        await this.repo.record(tx, f, userId, 'PDF_ARCHIVED', true);
      } else {
        if (await this.repo.duplicate(tx, f.sha256))
          throw new ConflictException(
            'An identical PDF is already present. Restore cancelled.',
          );
        await this.storage.read(f.storageKey, f.sha256);
        await this.repo.close(tx, request.archiveId!);
        await this.repo.record(
          tx,
          f,
          userId,
          'PDF_RESTORED',
          false,
          request.archiveId,
        );
      }
      const files = await this.repo.remaining(tx, f.documentId);
      await this.repo.setState(tx, f.documentId, remainingState(files));
      if (mode === 'restore' && f.document.siteId === null) {
        const before = await this.repo.verifiedPayments(
          tx,
          f.document.salaryMonth,
        );
        await this.payments.afterUpload(
          tx,
          [
            {
              type: f.document.type,
              month: iso(f.document.salaryMonth).slice(0, 7),
              kind: f.kind,
              token: '',
            },
          ],
          userId,
        );
        const after = new Set(
          await this.repo.verifiedPayments(tx, f.document.salaryMonth),
        );
        if (before.some((payment) => !after.has(payment)))
          throw new ConflictException(
            'Restore would change an existing verified payment.',
          );
      }
      return { id, mode };
    });
  }
}
