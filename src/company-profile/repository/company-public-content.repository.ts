import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const profileId = 1;
const logoSelect = {
  id: true, customerName: true, customerKey: true, mimeType: true,
  fileSize: true, isPublished: true, updatedAt: true,
} as const;

type AnnouncementData = { title: string; message: string; displayFrom: Date; displayTo: Date };
type LogoData = { customerName: string; customerKey: string; mimeType: string; fileSize: number; content: Buffer };

@Injectable()
export class CompanyPublicContentRepository {
  constructor(private readonly prisma: PrismaService) {}

  profile() {
    return this.prisma.companyProfile.findUnique({ where: { id: profileId }, select: { customers: true } });
  }
  listAnnouncements() {
    return this.prisma.companyAnnouncement.findMany({ where: { companyProfileId: profileId }, orderBy: [{ displayFrom: 'desc' }, { id: 'desc' }] });
  }
  createAnnouncement(data: AnnouncementData) {
    return this.prisma.companyAnnouncement.create({ data: { ...data, companyProfileId: profileId, isPublished: false } });
  }
  updateAnnouncement(id: number, data: AnnouncementData) {
    return this.prisma.companyAnnouncement.updateMany({ where: { id, companyProfileId: profileId }, data: { ...data, isPublished: false } });
  }
  publishAnnouncement(id: number, isPublished: boolean) {
    return this.prisma.companyAnnouncement.updateMany({ where: { id, companyProfileId: profileId }, data: { isPublished } });
  }
  deleteAnnouncement(id: number) {
    return this.prisma.companyAnnouncement.deleteMany({ where: { id, companyProfileId: profileId } });
  }
  listLogos() {
    return this.prisma.companyCustomerLogo.findMany({ where: { companyProfileId: profileId }, select: logoSelect, orderBy: [{ customerName: 'asc' }, { id: 'asc' }] });
  }
  saveLogo(data: LogoData) {
    const payload = { ...data, content: new Uint8Array(data.content) };
    return this.prisma.companyCustomerLogo.upsert({
      where: { companyProfileId_customerKey: { companyProfileId: profileId, customerKey: data.customerKey } },
      create: { ...payload, companyProfileId: profileId, isPublished: false },
      update: { ...payload, isPublished: false }, select: logoSelect,
    });
  }
  findLogo(id: number) {
    return this.prisma.companyCustomerLogo.findFirst({ where: { id, companyProfileId: profileId }, select: logoSelect });
  }
  publishLogo(id: number, isPublished: boolean) {
    return this.prisma.companyCustomerLogo.updateMany({ where: { id, companyProfileId: profileId }, data: { isPublished } });
  }
  deleteLogo(id: number) {
    return this.prisma.companyCustomerLogo.deleteMany({ where: { id, companyProfileId: profileId } });
  }
  image(id: number, publicOnly: boolean) {
    return this.prisma.companyCustomerLogo.findFirst({
      where: { id, companyProfileId: profileId, ...(publicOnly ? { isPublished: true, companyProfile: { publishOnLoginPage: true } } : {}) },
      select: { content: true, mimeType: true, fileSize: true, customerKey: true, companyProfile: { select: { customers: true } } },
    });
  }
}
