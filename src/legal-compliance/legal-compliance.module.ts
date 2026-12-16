import { PdfRemovalController } from './pdf-removal.controller';
import { PdfRemovalService } from './pdf-removal.service';
import { PdfRemovalRepository } from './pdf-removal.repository';
import { EcrReviewController } from './ecr-review.controller';
import { EcrReviewService } from './ecr-review.service';
import { EcrReviewRepository } from './ecr-review.repository';
import { PaymentService } from './payment.service';
import { PaymentRepository } from './payment.repository';
import { PaymentController } from './payment.controller';
import {
  ComplianceDashboardController,
  ComplianceNotificationController,
} from './compliance-dashboard.controller';
import { ComplianceDashboardRepository } from './compliance-dashboard.repository';
import { ComplianceDashboardService } from './compliance-dashboard.service';
import { ComplianceReportsRepository } from '../payroll/reports/compliance/repository/compliance-reports.repository';
import { ComplianceReportsService } from '../payroll/reports/compliance/compliance-reports.service';
import { ReconciliationController } from './reconciliation.controller';
import { ReconciliationService } from './reconciliation.service';
import { ReconciliationRepository } from './reconciliation.repository';
import { DocumentController } from './document.controller';
import { DocumentRepository } from './document.repository';
import { DocumentStorage } from './document.storage';
import { DocumentService } from './document.service';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ComplianceController } from './compliance.controller';
import { ComplianceService } from './compliance.service';
import { ComplianceRepository } from './compliance.repository';
@Module({
  imports: [PrismaModule],
  controllers: [
    PdfRemovalController,
    EcrReviewController,
    PaymentController,
    ComplianceDashboardController,
    ComplianceNotificationController,
    ComplianceController,
    DocumentController,
    ReconciliationController,
  ],
  providers: [
    PdfRemovalService,
    PdfRemovalRepository,
    EcrReviewService,
    EcrReviewRepository,
    PaymentService,
    PaymentRepository,
    ComplianceDashboardRepository,
    ComplianceDashboardService,
    ComplianceReportsRepository,
    ComplianceReportsService,
    ReconciliationRepository,
    ReconciliationService,
    ComplianceService,
    ComplianceRepository,
    DocumentRepository,
    DocumentStorage,
    DocumentService,
  ],
  exports: [ComplianceService],
})
export class LegalComplianceModule {}
