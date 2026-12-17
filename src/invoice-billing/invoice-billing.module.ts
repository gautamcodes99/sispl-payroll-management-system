import {
  BillingDashboardController,
  BillingNotificationController,
} from './billing-dashboard.controller';
import { BillingDashboardService } from './billing-dashboard.service';
import { BillingDashboardRepository } from './billing-dashboard.repository';
import { InvoiceController } from './invoice.controller';
import { InvoiceRepository } from './invoice.repository';
import { InvoiceService } from './invoice.service';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { BillingAdminController } from './billing-admin.controller';
import { BillingAdminRepository } from './billing-admin.repository';
import { BillingAdminService } from './billing-admin.service';

@Module({
  imports: [PrismaModule],
  controllers: [
    BillingDashboardController,
    BillingNotificationController,
    InvoiceController,
    BillingAdminController,
  ],
  providers: [
    BillingDashboardRepository,
    BillingDashboardService,
    InvoiceRepository,
    InvoiceService,
    BillingAdminRepository,
    BillingAdminService,
  ],
})
export class InvoiceBillingModule {}
