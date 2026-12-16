import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  ComplianceDocumentType,
  ComplianceFileKind,
  Prisma,
} from '@prisma/client';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { pdfContent } from './document.storage';
import { shiftMonth } from './compliance.rules';
import type { UploadItemDto } from './document.dto';
type Profile = {
  pfEstablishmentCode: string | null;
  esicEmployerCode: string | null;
  gstin: string | null;
  ptaxRegistrationNumber: string | null;
  mlwfRegistrationNumber: string | null;
};
export type Result = {
  method: string;
  type: ComplianceDocumentType | null;
  kind: ComplianceFileKind | null;
  registration: string | null;
  reference: string | null;
  statutoryMonth: string | null;
  rows?: Prisma.JsonArray;
  warnings: string[];
  paymentEvidence?: boolean;
  amount?: number | null;
  paidOn?: string | null;
};
export function identify(raw: Result, profile: Profile | null) {
  const type = raw.type ?? '';
  const code = type.startsWith('EPF')
    ? profile?.pfEstablishmentCode
    : type.startsWith('ESIC')
      ? profile?.esicEmployerCode
      : type.startsWith('GST')
        ? profile?.gstin
        : type.startsWith('PTAX')
          ? profile?.ptaxRegistrationNumber
          : type.startsWith('MLWF')
            ? profile?.mlwfRegistrationNumber
            : null;
  const clean = (s: string) => s.toUpperCase().replace(/[\s-]/g, '');
  const companyMatched =
    raw.registration && code ? clean(code) === clean(raw.registration) : null;
  const salaryMonth =
    raw.statutoryMonth && type.startsWith('PTAX')
      ? shiftMonth(raw.statutoryMonth, -1)
      : raw.statutoryMonth;
  return {
    ...raw,
    companyMatched,
    salaryMonth,
    warnings: [
      ...new Set([
        ...raw.warnings,
        ...(companyMatched === false
          ? ['COMPANY_MISMATCH']
          : companyMatched === null
            ? ['CHECK_COMPANY']
            : []),
      ]),
    ],
  };
}
export function assess(data: ReturnType<typeof identify>, item: UploadItemDto) {
  if (data.warnings.includes('TEST_DOCUMENT'))
    throw new BadRequestException('Test document cannot be confirmed.');
  if (data.companyMatched === false)
    throw new BadRequestException('Company registration mismatch.');
  if (data.type && data.type !== item.type)
    throw new BadRequestException('Document type differs from the preview.');
  if (data.salaryMonth && data.salaryMonth !== item.month)
    throw new BadRequestException(
      'Salary month differs from the statutory period.',
    );
  if (data.kind === 'SUPPLEMENTARY' && item.kind === 'ORIGINAL')
    throw new BadRequestException('Select Supplementary for this ECR.');
  const ecr = item.type === 'EPF_ECR' || item.type === 'ESIC_ECR';
  const ready =
    ecr &&
    item.siteId &&
    data.type === item.type &&
    data.companyMatched === true &&
    data.salaryMonth === item.month &&
    data.rows?.length &&
    !data.warnings.length;
  return {
    extractionMethod: data.method,
    extractedData: data as Prisma.InputJsonObject,
    referenceNumber: data.reference,
    confirmedData: ready
      ? {
          companyMatched: true,
          month: item.month,
          siteId: item.siteId!,
          type: item.type,
          rows: data.rows!,
        }
      : undefined,
  };
}
let active = false;
export async function extractBatch(files: Buffer[], profile: Profile | null) {
  if (active)
    throw new ServiceUnavailableException(
      'Another PDF batch is processing. Retry shortly.',
    );
  active = true;
  try {
    const results: ReturnType<typeof identify>[] = [];
    for (const bytes of files) {
      const result = await new Promise<Result>((resolve, reject) => {
        const cwd = join(process.cwd(), 'tools', 'compliance-extractor');
        const env: NodeJS.ProcessEnv = {};
        for (const k of [
          'SystemRoot',
          'WINDIR',
          'TEMP',
          'TMP',
          'LANG',
          'HOME',
          'LOCALAPPDATA',
          'USERPROFILE',
          'PATH',
        ])
          if (process.env[k]) env[k] = process.env[k];
        const proc = execFile(
          process.execPath,
          ['--max-old-space-size=384', 'worker.mjs'],
          {
            cwd,
            env,
            windowsHide: true,
            timeout: 60000,
            killSignal: 'SIGKILL',
            maxBuffer: 4 * 1024 * 1024,
            encoding: 'utf8',
          },
          (err, out) => {
            if (err)
              return reject(
                err.code === 2
                  ? new BadRequestException(
                      'PDF could not be parsed. Check encryption, page count and document integrity.',
                    )
                  : new ServiceUnavailableException(
                      'Local extraction worker unavailable or timed out.',
                    ),
              );
            try {
              resolve(JSON.parse(out));
            } catch {
              reject(
                new ServiceUnavailableException('Invalid extraction response.'),
              );
            }
          },
        );
        proc.stdin?.on('error', () => undefined);
        proc.stdin?.end(pdfContent(bytes));
      });
      results.push(identify(result, profile));
    }
    return results;
  } finally {
    active = false;
  }
}
