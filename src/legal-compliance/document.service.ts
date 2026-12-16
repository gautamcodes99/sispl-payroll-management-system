import { PaymentService } from './payment.service';
import { assess, extractBatch } from './extraction';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ComplianceRepository } from './compliance.repository';
import { DocumentRepository } from './document.repository';
import type { Incoming } from './document.repository';
import { DocumentStorage, inspectPdf } from './document.storage';
import type { PdfInput, UploadItemDto } from './document.dto';
import { maxFiles } from './document.dto';
import { defaults, monthDate, schedule } from './compliance.rules';
import { siteTypes } from './compliance.dto';
import type { DeadlinesDto } from './compliance.dto';

export function validateScope(item: UploadItemDto) {
  if (siteTypes.includes(item.type) !== (item.siteId !== undefined))
    throw new BadRequestException('Select one site for site documents only.');
  if ((item.kind === 'REVISED') !== (item.replacesId !== undefined))
    throw new BadRequestException(
      'A revised file must identify the original file it replaces.',
    );
}
@Injectable()
export class DocumentService {
  private readonly logger = new Logger(DocumentService.name);
  constructor(
    private readonly repo: DocumentRepository,
    private readonly settings: ComplianceRepository,
    private readonly store: DocumentStorage,
    private readonly payments: PaymentService,
  ) {}
  private inspect(files: PdfInput[]) {
    if (!files?.length || files.length > maxFiles)
      throw new BadRequestException('Select 1 to 10 PDF files.');
    return files.map(inspectPdf);
  }
  async preview(files: PdfInput[], userId: number) {
    const meta = this.inspect(files);
    const matches = await this.repo.duplicates(meta.map((m) => m.sha256));
    const previews = await extractBatch(
      files.map((f) => f.buffer),
      await this.repo.profile(),
    );
    return meta.map((m, i) => ({
      extraction: previews[i],
      ...m,
      token: this.store.token(userId, m.sha256),
      duplicates: matches
        .filter((d) => d.sha256 === m.sha256)
        .map(({ id, documentId }) => ({ id, documentId })),
      repeatedInBatch: meta.filter((v) => v.sha256 === m.sha256).length > 1,
    }));
  }
  async confirm(files: PdfInput[], items: UploadItemDto[], userId: number) {
    const meta = this.inspect(files);
    if (meta.length !== items.length)
      throw new BadRequestException(
        'Supply one item per file in preview order.',
      );
    if (new Set(meta.map((m) => m.sha256)).size !== meta.length)
      throw new ConflictException(
        'Repeated PDF in this batch. Review the preview.',
      );
    const dates: Pick<
      Incoming,
      'salaryMonth' | 'statutoryMonth' | 'dueDate'
    >[] = [];
    for (const [i, item] of items.entries()) {
      validateScope(item);
      if (meta[i].portalTrailer && item.type !== 'ESIC_ECR')
        throw new BadRequestException(
          'Review this portal export as an ESIC ECR.',
        );
      if (!this.store.valid(item.token, userId, meta[i].sha256))
        throw new BadRequestException(
          'Preview expired or file changed. Preview again.',
        );
      if (item.siteId && !(await this.settings.site(item.siteId)))
        throw new NotFoundException('Site not found.');
      const salaryMonth = monthDate(item.month);
      const settings = await this.settings.settings(salaryMonth);
      const plan = schedule(
        item.type,
        item.month,
        settings ? (settings.value as unknown as DeadlinesDto) : defaults,
      );
      if (!plan.dueDate)
        throw new BadRequestException(
          'This document does not apply to the salary month.',
        );
      dates.push({
        salaryMonth,
        statutoryMonth: monthDate(plan.statutoryMonth),
        dueDate: new Date(plan.dueDate),
      });
    }
    const readings = await extractBatch(
      files.map((f) => f.buffer),
      await this.repo.profile(),
    );
    const analyses = items.map((item, i) => assess(readings[i], item));
    const written: Awaited<ReturnType<DocumentStorage['write']>>[] = [];
    try {
      const rows: Incoming[] = [];
      for (const [i, file] of files.entries()) {
        const saved = await this.store.write(file.buffer);
        written.push(saved);
        rows.push({
          ...meta[i],
          analysis: analyses[i],
          ...dates[i],
          storageKey: saved.key,
          item: items[i],
        });
      }
      const result = await this.repo.save(
        rows,
        userId,
        (row, duplicate, target, inactive) => {
          if (duplicate)
            throw new ConflictException(
              'This PDF already exists. Review the original upload.',
            );
          if (inactive)
            throw new ConflictException('Document is not applicable.');
          if (row.item.kind === 'REVISED' && !target)
            throw new ConflictException(
              'Choose an unreplaced file from the same document.',
            );
        },
        (tx) => this.payments.afterUpload(tx, items, userId),
      );
      return result.map((f) => ({ ...f, byteSize: Number(f.byteSize) }));
    } catch (error) {
      // Never remove a file if transaction outcome is uncertain.
      try {
        const saved = await this.repo.stored(written.map((w) => w.key));
        for (const w of written)
          if (!saved.some((f) => f.storageKey === w.key)) await w.discard();
      } catch {
        this.logger.error('Compliance file cleanup requires review.');
      }
      throw error;
    }
  }
  async history(id: number) {
    const row = await this.repo.history(id);
    if (!row) throw new NotFoundException('Compliance document not found.');
    return {
      ...row,
      files: row.files.map(({ _count, ...f }) => ({ ...f, replaced: _count.revisions > 0, byteSize: Number(f.byteSize) })),
    };
  }
  async download(id: number) {
    const row = await this.repo.download(id);
    if (!row) throw new NotFoundException('Compliance file not found.');
    return this.store.read(row.storageKey, row.sha256);
  }
}
