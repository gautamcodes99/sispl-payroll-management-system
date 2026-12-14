import { BadRequestException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { SaveCompanyAnnouncementDto, UploadCompanyCustomerLogoDto } from '../dto/company-public-content.dto';
import { CompanyPublicContentRepository } from '../repository/company-public-content.repository';

export const MAX_COMPANY_LOGO_SIZE = 512 * 1024;
const types = new Set(['image/jpeg', 'image/png', 'image/webp']);
export type CompanyLogoFile = { buffer: Buffer; mimetype: string; size: number };

// Same name parsing as the existing public customer list.
export function companyCustomerNames(value: string | null | undefined): string[] {
  const names = (value ?? '').split(/\r?\n/).map((line) => line.trim().replace(/^[-*]\s*/, '')).filter(Boolean);
  return [...new Map(names.map((name) => [name.toLowerCase(), name])).values()];
}
export function indiaCalendarDate(now = new Date()): Date {
  return new Date(new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10) + 'T00:00:00.000Z');
}
function date(value: string): Date {
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || value < '1900-01-01') {
    throw new BadRequestException('Enter a valid calendar date.');
  }
  return parsed;
}

@Injectable()
export class CompanyPublicContentService {
  constructor(private readonly repository: CompanyPublicContentRepository) {}

  private async profile() {
    const profile = await this.repository.profile();
    if (!profile) throw new BadRequestException('Save Company Profile first.');
    return profile;
  }
  private announcement(dto: SaveCompanyAnnouncementDto) {
    const title = dto.title.trim();
    const message = dto.message.trim();
    const displayFrom = date(dto.displayFrom);
    const displayTo = date(dto.displayTo);
    if (!title || !message) throw new BadRequestException('Title and message are required.');
    if (displayFrom > displayTo) throw new BadRequestException('Display To must not precede Display From.');
    return { title, message, displayFrom, displayTo };
  }
  private found(result: { count: number }) {
    if (!result.count) throw new NotFoundException('Company content not found.');
    return { success: true };
  }
  async list() {
    const profile = await this.repository.profile();
    const [announcements, logos] = await Promise.all([this.repository.listAnnouncements(), this.repository.listLogos()]);
    return { success: true, data: { customers: companyCustomerNames(profile?.customers), announcements, logos } };
  }
  async createAnnouncement(dto: SaveCompanyAnnouncementDto) {
    await this.profile();
    return { success: true, data: await this.repository.createAnnouncement(this.announcement(dto)) };
  }
  async updateAnnouncement(id: number, dto: SaveCompanyAnnouncementDto) {
    return this.found(await this.repository.updateAnnouncement(id, this.announcement(dto)));
  }
  async publishAnnouncement(id: number, value: boolean) {
    return this.found(await this.repository.publishAnnouncement(id, value));
  }
  async deleteAnnouncement(id: number) {
    return this.found(await this.repository.deleteAnnouncement(id));
  }
  async uploadLogo(file: CompanyLogoFile, dto: UploadCompanyCustomerLogoDto) {
    const profile = await this.profile();
    const key = dto.customerName.trim().toLowerCase();
    const name = companyCustomerNames(profile.customers).find((value) => value.toLowerCase() === key);
    if (!name || name.length > 250) throw new BadRequestException('Select an existing customer from the saved Company Profile.');
    if (!file || !types.has(file.mimetype) || !file.buffer?.length || file.size !== file.buffer.length || file.size > MAX_COMPANY_LOGO_SIZE) {
      throw new BadRequestException('Upload a JPEG, PNG or WebP logo up to 512 KB.');
    }
    return { success: true, data: await this.repository.saveLogo({ customerName: name, customerKey: key, mimeType: file.mimetype, fileSize: file.size, content: Buffer.from(file.buffer) }) };
  }
  async publishLogo(id: number, value: boolean) {
    if (value) {
      const logo = await this.repository.findLogo(id);
      if (!logo) throw new NotFoundException('Customer logo not found.');
      const profile = await this.profile();
      if (!companyCustomerNames(profile.customers).some((name) => name.toLowerCase() === logo.customerKey)) throw new BadRequestException('Customer is no longer in Company Profile.');
    }
    return this.found(await this.repository.publishLogo(id, value));
  }
  async deleteLogo(id: number) {
    return this.found(await this.repository.deleteLogo(id));
  }
  async image(id: number, publicOnly: boolean) {
    const logo = await this.repository.image(id, publicOnly);
    if (!logo || !types.has(logo.mimeType) || !logo.content.length || logo.content.length !== logo.fileSize || logo.fileSize > MAX_COMPANY_LOGO_SIZE || (publicOnly && !companyCustomerNames(logo.companyProfile.customers).some((name) => name.toLowerCase() === logo.customerKey))) {
      throw new NotFoundException('Customer logo not found.');
    }
    return new StreamableFile(Buffer.from(logo.content), { type: logo.mimeType, length: logo.fileSize });
  }
}
