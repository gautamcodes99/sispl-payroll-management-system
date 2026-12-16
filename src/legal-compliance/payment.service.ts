import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ComplianceState, Prisma } from '@prisma/client';
import type { UploadItemDto } from './document.dto';
import { PaymentRepository } from './payment.repository';
import {
  evaluate,
  paidTypes,
  evidenceTypes,
  transactionKey,
  usableDate,
} from './payment.rules';
import type { Source, Decision } from './payment.rules';
import { monthDate } from './compliance.rules';
import type { ReviewPaymentDto } from './payment.dto';
type Tx = Prisma.TransactionClient;
@Injectable()
export class PaymentService {
  constructor(private readonly repo: PaymentRepository) {}
  history(month: string) {
    return this.repo.history(monthDate(month));
  }
  private async updateDocuments(
    tx: Tx,
    files: Source[],
    states: Map<number, ComplianceState>,
  ) {
    for (const id of new Set(files.map((f) => f.documentId))) {
      const values = files
        .filter((f) => f.documentId === id)
        .map((f) => states.get(f.id) ?? f.state);
      const state = values.some(
        (s) => s !== 'COMPLETED' && s !== 'COMPLETED_WITH_REMARKS',
      )
        ? 'REVIEW_REQUIRED'
        : values.includes('COMPLETED_WITH_REMARKS')
          ? 'COMPLETED_WITH_REMARKS'
          : 'COMPLETED';
      await this.repo.setState(tx, id, state);
    }
  }
  async afterUpload(tx: Tx, items: UploadItemDto[], userId: number) {
    const states = new Map<number, ComplianceState>();
    const scopes = new Set(
      items
        .filter((i) => evidenceTypes.includes(i.type))
        .map((i) => i.month + '/' + i.type.split('_')[0]),
    );
    for (const scope of scopes) {
      const [month, prefix] = scope.split('/');
      const types = evidenceTypes.filter((t) => t.startsWith(prefix + '_'));
      const files = await this.repo.active(tx, monthDate(month), types);
      const decisions = evaluate(files);
      for (const f of files) {
        if (f.manual || f.state === 'COMPLETED_WITH_REMARKS') continue;
        const d = decisions.get(f.id) ?? { reason: 'AWAITING_MATCH' };
        const state = d.reason === 'MATCHED' ? 'COMPLETED' : 'REVIEW_REQUIRED';
        states.set(f.id, state);
        await this.repo.write(tx, f, d, state, userId);
      }
      await this.updateDocuments(tx, files, states);
    }
    return states;
  }
  async verify(fileId: number, body: ReviewPaymentDto, userId: number) {
    if (
      !usableDate(body.paidOn) ||
      Number(body.amount) <= 0 ||
      !body.remarks.trim()
    )
      throw new BadRequestException(
        'A valid payment date, positive amount and remarks are required.',
      );
    return this.repo.review(async (tx) => {
      const link = await this.repo.find(tx, fileId);
      if (!link) throw new NotFoundException('Current file not found.');
      const { type, siteId, salaryMonth } = link.document;
      if (siteId !== null || !paidTypes.includes(type))
        throw new BadRequestException('Select a company paid challan.');
      const files = await this.repo.active(tx, salaryMonth, [type]);
      const f = files.find((x) => x.id === fileId);
      if (!f || f.state !== 'REVIEW_REQUIRED' || f.hasPayment)
        throw new ConflictException(
          'Only outstanding receipts may be reviewed.',
        );
      const d = f.data;
      if (
        d.companyMatched === false ||
        d.warnings?.some((x) =>
          ['TEST_DOCUMENT', 'GENERATED_ONLY'].includes(x),
        ) ||
        d.paymentEvidence === false
      )
        throw new BadRequestException(
          'Upload valid payment evidence before confirmation.',
        );
      if (d.type && d.type !== type)
        throw new ConflictException('Unexpected receipt type.');
      if (
        type === 'EPF_PAID_CHALLAN' &&
        d.paymentType?.toLowerCase() === 'part' &&
        !body.isPartial
      )
        throw new ConflictException(
          'A part receipt cannot be treated as a full payment.',
        );
      const ref = body.bankReference.toUpperCase(),
        challan = body.challanNumber.toUpperCase();
      if (
        d.method === 'TEXT' &&
        ((d.bankReference && d.bankReference.toUpperCase() !== ref) ||
          (d.reference && d.reference.toUpperCase() !== challan) ||
          (d.amount != null && d.amount !== Number(body.amount)) ||
          (d.paidOn && d.paidOn !== body.paidOn))
      )
        throw new ConflictException(
          'Entered values conflict with the receipt. Upload a corrected document.',
        );
      if (
        files.some(
          (x) =>
            x.id !== f.id &&
            x.data.reference?.toUpperCase() === challan &&
            (!body.isPartial || x.data.paymentType?.toLowerCase() !== 'part'),
        )
      )
        throw new ConflictException('Duplicate challan. Review revisions.');
      const decision: Decision = {
        reason: 'MANUAL_VERIFICATION',
        payment: {
          transactionKey: transactionKey(type, ref),
          challanNumber: challan,
          bankReference: ref,
          amount: Number(body.amount),
          paidOn: new Date(body.paidOn),
          isPartial: body.isPartial,
        },
      };
      const state = body.isPartial
        ? 'REVIEW_REQUIRED'
        : 'COMPLETED_WITH_REMARKS';
      await this.repo.write(
        tx,
        f,
        decision,
        state,
        userId,
        body.remarks.trim(),
      );
      await this.updateDocuments(tx, files, new Map([[fileId, state]]));
      return { fileId, state };
    });
  }
}
