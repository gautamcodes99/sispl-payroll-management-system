import { EcrReviewService } from './ecr-review.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ComplianceReportsService } from '../payroll/reports/compliance/compliance-reports.service';
import { ReconciliationRepository } from './reconciliation.repository';
import { confirmedRows, reconcile } from './reconciliation.rules';
import type { Entry } from './reconciliation.rules';
import { iso } from './compliance.rules';
const fingerprint = (data: unknown) =>
  createHash('sha256').update(JSON.stringify(data)).digest('hex');
const sourceHash = (
  files: { id: number; sha256: string; confirmedData: unknown }[],
) => fingerprint(files.map((f) => [f.id, f.sha256, f.confirmedData]));
@Injectable()
export class ReconciliationService {
  constructor(
    private readonly repo: ReconciliationRepository,
    private readonly reports: ComplianceReportsService,
    private readonly review: EcrReviewService,
  ) {}
  private async source(id: number) {
    const doc = await this.repo.document(id);
    if (!doc) throw new NotFoundException('Compliance document not found.');
    const { type, siteId, salaryMonth, files } = doc;
    if (!siteId || (type !== 'EPF_ECR' && type !== 'ESIC_ECR'))
      throw new BadRequestException('Choose a site EPF or ESIC ECR.');
    if (doc.state === 'NOT_APPLICABLE' || !files.length)
      throw new ConflictException('No applicable ECR files.');
    return { type, siteId, salaryMonth, files };
  }
  async run(documentId: number, createdById: number) {
    const { type, siteId, salaryMonth, files } = await this.source(documentId);
    const month = iso(salaryMonth).slice(0, 7);
    const rows = files.flatMap((f) =>
      confirmedRows(f.confirmedData, type, siteId, month, f.id),
    );
    const annexure =
      type === 'EPF_ECR'
        ? await this.reports.getPfAnnexure(siteId, salaryMonth)
        : await this.reports.getEsicAnnexure(siteId, salaryMonth);
    const payrollRunId = annexure.report.payrollRunId;
    const ids = new Map(
      (await this.repo.snapshots(payrollRunId)).map((s) => [
        s.employeeId,
        s.id,
      ]),
    );
    const employees: Entry[] = annexure.employees.map((e) => {
      const snapshotId = ids.get(e.employeeId);
      if (!snapshotId)
        throw new ConflictException(
          'Payroll snapshot changed. Refresh before comparing.',
        );
      const common = {
        snapshotId,
        employeeId: e.employeeId,
        name: e.employeeName,
        days: e.payableDays,
      };
      return 'pfEmployee' in e
        ? {
            ...common,
            identifier: e.uanNumber,
            wages: e.pfWages,
            gross: e.grossPay,
            employeeContribution: e.pfEmployee,
            employerContribution: e.pfEmployer,
          }
        : {
            ...common,
            identifier: e.esicNumber,
            wages: e.esicWages,
            employeeContribution: e.esicEmployee,
          };
    });
    const { summary, items } = reconcile(type, employees, rows);
    const signature = sourceHash(files);
    const runKey = fingerprint([
      signature,
      payrollRunId,
      annexure.report.payrollRunStatus,
      employees,
    ]);
    return this.repo.transaction(async (tx) => {
      await this.review.assertReady(documentId, tx);
      const current = await this.repo.current(
        tx,
        documentId,
        siteId,
        salaryMonth,
      );
      if (
        current.run?.id !== payrollRunId ||
        current.run.status !== annexure.report.payrollRunStatus ||
        signature !== sourceHash(current.files)
      )
        throw new ConflictException(
          'Source data changed. Refresh before comparing.',
        );
      if (
        (current.latest?.summary as { runKey?: string } | undefined)?.runKey ===
        runKey
      )
        throw new ConflictException(
          'Already compared. Open the latest reconciliation.',
        );
      const record = await this.repo.persist(
        tx,
        {
          documentId,
          createdById,
          payrollRunId,
          sourceFileIds: files.map((f) => f.id),
          summary: {
            ...summary,
            month,
            siteId,
            signature,
            runKey,
            payrollStatus: current.run.status,
          },
        },
        items,
      );
      const state =
        summary.exceptionRows || current.run.status !== 'FINALIZED'
          ? 'REVIEW_REQUIRED'
          : 'COMPLETED';
      await this.repo.decision(tx, documentId, state, createdById, record.id);
      return record;
    });
  }
  async history(documentId: number) {
    await this.source(documentId);
    return this.repo.history(documentId);
  }
  async detail(id: number) {
    const record = await this.repo.detail(id);
    if (!record) throw new NotFoundException('Reconciliation not found.');
    return record;
  }
  async accept(id: number, itemIds: number[], remarks: string, userId: number) {
    const reason = remarks.trim();
    if (!reason) throw new BadRequestException('Justification is required.');
    const record = await this.detail(id);
    const { siteId, salaryMonth } = await this.source(record.documentId);
    return this.repo.transaction(async (tx) => {
      await this.review.assertReady(record.documentId, tx);
      const { run, files, latest } = await this.repo.current(
        tx,
        record.documentId,
        siteId,
        salaryMonth,
      );
      const summary = record.summary as {
        signature?: string;
        payrollStatus?: string;
      };
      if (
        latest?.id !== id ||
        run?.id !== record.payrollRunId ||
        run.status !== 'FINALIZED' ||
        summary.payrollStatus !== run.status ||
        summary.signature !== sourceHash(files)
      )
        throw new ConflictException(
          'Review requires the latest comparison with finalized payroll and current ECRs.',
        );
      const pending = await this.repo.reviewed(tx, id);
      const available = new Set(pending.map((i) => i.id));
      if (itemIds.some((i) => !available.has(i)))
        throw new ConflictException(
          'Select only unresolved exceptions from this reconciliation.',
        );
      await this.repo.accept(tx, record.documentId, itemIds, userId, reason);
      const remaining = available.size - itemIds.length;
      if (!remaining)
        await this.repo.decision(
          tx,
          record.documentId,
          'COMPLETED_WITH_REMARKS',
          userId,
          id,
          reason,
        );
      return { accepted: itemIds.length, remaining };
    });
  }
}
