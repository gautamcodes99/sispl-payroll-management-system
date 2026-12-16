import { activePdf } from './pdf-visibility';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ItemDto, DeadlinesDto } from './compliance.dto';

@Injectable()
export class ComplianceRepository {
  constructor(private readonly db: PrismaService) {}
  site(id: number) {
    return this.db.site.findUnique({
      where: { id },
      select: { id: true, siteName: true },
    });
  }
  settings(at: Date) {
    return this.db.complianceSetting.findFirst({
      where: { key: 'DEADLINES', effectiveFrom: { lte: at } },
      orderBy: { effectiveFrom: 'desc' },
    });
  }
  saveSettings(at: Date, createdById: number, deadlines: DeadlinesDto) {
    return this.db.complianceSetting.create({
      data: {
        effectiveFrom: at,
        key: 'DEADLINES',
        value: { ...deadlines },
        createdById,
      },
    });
  }
  saveChecklist(
    siteId: number,
    at: Date,
    createdById: number,
    items: ItemDto[],
  ) {
    return this.db.complianceChecklist.createMany({
      data: items.map(({ itemCode, requirement }) => ({
        siteId,
        itemCode,
        requirement,
        effectiveFrom: at,
        createdById,
      })),
    });
  }
  checklist(siteId: number, at: Date) {
    return this.db.complianceChecklist.findMany({
      where: { siteId, effectiveFrom: { lte: at } },
      orderBy: { effectiveFrom: 'desc' },
      distinct: ['itemCode'],
    });
  }
  readMonth(at: Date, siteId?: number) {
    return this.db.$transaction(
      [
        this.db.complianceSetting.findFirst({
          where: { key: 'DEADLINES', effectiveFrom: { lte: at } },
          orderBy: { effectiveFrom: 'desc' },
        }),
        this.db.site.findMany({
          where: { id: siteId },
          select: { id: true, siteName: true, status: true },
          orderBy: { siteName: 'asc' },
        }),
        this.db.complianceChecklist.findMany({
          where: { siteId, effectiveFrom: { lte: at } },
          orderBy: { effectiveFrom: 'desc' },
          distinct: ['siteId', 'itemCode'],
        }),
        this.db.complianceDocument.findMany({
          where: {
            salaryMonth: at,
            ...(siteId ? { OR: [{ siteId }, { siteId: null }] } : {}),
          },
          select: {
            id: true,
            siteId: true,
            type: true,
            state: true,
            dueDate: true,
            statutoryMonth: true,
            _count: { select: { files: { where: activePdf } } },
          },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
