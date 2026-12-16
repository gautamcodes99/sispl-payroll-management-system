import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Prisma } from '@prisma/client';
import { EcrReviewRepository } from './ecr-review.repository';
import { DocumentStorage } from './document.storage';
import { confirmedRows } from './reconciliation.rules';
import { iso } from './compliance.rules';

type Source = Awaited<ReturnType<EcrReviewRepository['load']>>;
type Cell = Record<string, unknown>;
const code = (v: unknown) =>
  typeof v === 'string' ? v.toUpperCase().replace(/[\s-]/g, '') : '';
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
const cents = (v: unknown) =>
  num(v) === null ? NaN : Math.round(Number(v) * 100);
const object = (v: unknown): Cell =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Cell) : {};
export function inspectEcr({ document: d, profile }: Source) {
  if (!d) throw new NotFoundException('ECR document not found.');
  const { siteId, type } = d;
  if (!siteId || !d.site || (type !== 'EPF_ECR' && type !== 'ESIC_ECR'))
    throw new BadRequestException('Choose a site ECR.');
  if (d.state === 'NOT_APPLICABLE' || !d.files.length)
    throw new ConflictException('No current ECR files.');
  const pf = type === 'EPF_ECR',
    month = iso(d.salaryMonth).slice(0, 7),
    registration = pf
      ? profile?.pfEstablishmentCode
      : profile?.esicEmployerCode;
  const files = d.files.map((f) => {
    const a = object(f.extractedData);
    const warnings: string[] = [];
    const match =
      !!code(registration) && code(registration) === code(a.registration);
    if (!code(registration))
      warnings.push(
        'Missing ' +
          (pf ? 'PF establishment' : 'ESIC employer') +
          ' code in Company Profile. Verify the official code there, then refresh.',
      );
    else if (!code(a.registration))
      warnings.push('Registration could not be extracted from this PDF.');
    else if (!match)
      warnings.push('Registration differs from Company Profile.');
    if (a.type !== type)
      warnings.push('The extracted scheme does not match this ECR.');
    if (a.statutoryMonth !== month || a.salaryMonth !== month)
      warnings.push(
        'The extracted month does not match the selected salary month.',
      );
    if (a.kind && a.kind !== f.kind && f.kind !== 'REVISED')
      warnings.push('The PDF classification differs from the upload.');
    if (!Array.isArray(a.warnings))
      warnings.push('Extraction checks unavailable.');
    else
      for (const w of a.warnings)
        if (w !== 'CHECK_COMPANY' || !match)
          warnings.push(String(w).replaceAll('_', ' '));
    const rows = Array.isArray(a.rows) ? a.rows.map(object) : [];
    const payload = { type, month, siteId, companyMatched: match, rows };
    if (
      !rows.length ||
      rows.length !== a.memberCount ||
      rows.some((r, i) => r.serial !== i + 1)
    )
      warnings.push('Check member count and row sequence.');
    if (match)
      try {
        confirmedRows(payload, type, siteId, month, f.id);
      } catch {
        warnings.push('Employee rows are incomplete or invalid.');
      }
    const sum = (k: string) => rows.reduce((s, r) => s + cents(r[k]), 0);
    if (
      sum('employeeContribution') !== cents(a.employee) ||
      (pf
        ? sum('eps') !== cents(a.eps) ||
          sum('er') !== cents(a.er) ||
          rows.some(
            (r) => cents(r.eps) + cents(r.er) !== cents(r.employerContribution),
          )
        : sum('wages') !== cents(a.totalWages) ||
          cents(a.employee) + cents(a.employer) !== cents(a.totalContribution))
    )
      warnings.push('Extracted contributions or wages do not balance.');
    if (f.confirmedData && !isDeepStrictEqual(f.confirmedData, payload))
      warnings.push(
        'Existing confirmation differs. Review the source before proceeding.',
      );
    const version = createHash('sha256')
      .update(
        JSON.stringify([
          d.id,
          siteId,
          d.site?.siteName,
          month,
          type,
          profile?.companyName,
          registration,
          f.id,
          f.sha256,
          f.kind,
          f.version,
          a,
        ]),
      )
      .digest('hex');
    const fields = [
      'serial',
      'name',
      'identifier',
      'gross',
      'wages',
      'employeeContribution',
      'eps',
      'er',
      'employerContribution',
      'ncpDays',
      'days',
    ];
    const safeRows = rows.map((r) =>
      Object.fromEntries(
        fields.map((k) => [
          k,
          k === 'name' || k === 'identifier' ? text(r[k]) : num(r[k]),
        ]),
      ),
    );
    const employer = pf
      ? num(a.eps) !== null && num(a.er) !== null
        ? (cents(a.eps) + cents(a.er)) / 100
        : null
      : num(a.employer);
    return {
      payload,
      storageKey: f.storageKey,
      sha: f.sha256,
      view: {
        id: f.id,
        filename: f.originalName,
        kind: f.kind,
        number: f.version,
        version,
        matched: match,
        registration: text(a.registration),
        period: text(a.statutoryMonth),
        reference: text(a.reference),
        classification: text(a.kind),
        members: num(a.memberCount),
        employee: num(a.employee),
        employer,
        wages:
          Number.isFinite(sum('wages')) && rows.length
            ? sum('wages') / 100
            : null,
        confirmed: !!f.confirmedData && !warnings.length,
        warnings: [...new Set(warnings)],
        rows: safeRows,
      },
    };
  });
  return {
    files,
    month,
    siteId,
    type,
    siteName: d.site.siteName,
    company: profile?.companyName || '',
    registration: registration || '',
  };
}
@Injectable()
export class EcrReviewService {
  constructor(
    private readonly repo: EcrReviewRepository,
    private readonly storage: DocumentStorage,
  ) {}
  async assertReady(id: number, tx: Prisma.TransactionClient) {
    await this.repo.lockProfile(tx);
    const { files } = inspectEcr(await this.repo.load(id, tx));
    if (files.some((f) => !f.view.confirmed))
      throw new ConflictException(
        'Review the current ECR files and registration before comparing or accepting results.',
      );
  }
  async view(id: number) {
    const source = await this.repo.load(id);
    const { files, ...info } = inspectEcr(source);
    const run = await this.repo.payroll(
      info.siteId,
      source.document!.salaryMonth,
    );
    return {
      ...info,
      payroll: run?.status ?? null,
      files: files.map((f) => f.view),
    };
  }
  async confirm(id: number, fileId: number, version: string, userId: number) {
    const select = (s: Source) => {
      const file = inspectEcr(s).files.find((f) => f.view.id === fileId);
      if (!file) throw new NotFoundException('Current ECR file not found.');
      if (file.view.version !== version)
        throw new ConflictException(
          'File or profile changed. Refresh and review again.',
        );
      if (file.view.confirmed)
        throw new ConflictException('ECR already confirmed.');
      if (file.view.warnings.length)
        throw new ConflictException(file.view.warnings.join(' '));
      return file;
    };
    const before = select(await this.repo.load(id));
    await this.storage.read(before.storageKey, before.sha);
    return this.repo.locked(async (tx) => {
      const file = select(await this.repo.load(id, tx));
      await this.repo.save(
        tx,
        id,
        fileId,
        file.payload as Prisma.InputJsonObject,
        version,
        userId,
      );
      return { fileId, confirmed: true };
    });
  }
}
