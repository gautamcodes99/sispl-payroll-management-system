import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  NotFoundException,
} from '@nestjs/common';
import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { mkdir, open, realpath, unlink, lstat } from 'node:fs/promises';
import { join, resolve, isAbsolute, basename } from 'node:path';
import { homedir } from 'node:os';
import { maxBytes } from './document.dto';
import type { PdfInput } from './document.dto';

export function digest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}
// Some ESIC exports append the portal page after the last PDF revision.
// Never pass the portal page to a renderer, client or extraction process.
export function pdfContent(bytes: Buffer) {
  const end = bytes.lastIndexOf('%%EOF');
  if (end < 0) throw new BadRequestException('Incomplete PDF.');
  const tail = bytes.subarray(end + 5).toString('latin1');
  if (!tail.trim()) return bytes;
  const footer = bytes.subarray(Math.max(0, end - 128), end).toString('latin1');
  if (
    tail.length > 131072 ||
    !/startxref\s+\d+\s*$/.test(footer) ||
    !/^\s*<!DOCTYPE html PUBLIC [^>]*XHTML/i.test(tail) ||
    !/esic/i.test(tail) ||
    !/contribution/i.test(tail) ||
    !/<\/html>\s*$/i.test(tail)
  )
    throw new BadRequestException('Unexpected content after PDF.');
  return bytes.subarray(0, end + 5);
}
export function inspectPdf(file: PdfInput) {
  const name = file.originalname;
  const bytes = file.buffer;
  if (
    !name ||
    name.length > 240 ||
    /[\\/\x00-\x1f\x7f]/.test(name) ||
    !name.toLowerCase().endsWith('.pdf') ||
    file.mimetype !== 'application/pdf' ||
    !Buffer.isBuffer(bytes) ||
    bytes.length > maxBytes ||
    !/^%PDF-\d\.\d/.test(bytes.subarray(0, 8).toString('latin1'))
  )
    throw new BadRequestException(
      'Expected a PDF with a valid header and end marker.',
    );
  const content = pdfContent(bytes);
  return {
    originalName: name,
    byteSize: bytes.length,
    sha256: digest(bytes),
    portalTrailer: content.length !== bytes.length,
  };
}
@Injectable()
export class DocumentStorage {
  // Stateless previews. No pending PDFs written to disk.
  private readonly secret = randomBytes(32);
  private sign(userId: number, sha: string, expires: number) {
    return createHmac('sha256', this.secret)
      .update([userId, sha, expires].join(':'))
      .digest('hex');
  }
  token(userId: number, sha: string) {
    const expires = Date.now() + 15 * 60000;
    return expires + '.' + this.sign(userId, sha, expires);
  }
  valid(token: string, userId: number, sha: string) {
    const [until, sig] = token.split('.');
    const expected = this.sign(userId, sha, Number(until));
    return (
      Number(until) > Date.now() &&
      sig?.length === 64 &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(sig, 'ascii'))
    );
  }
  private async directory() {
    const base =
      process.env.COMPLIANCE_STORAGE_DIR ||
      (process.platform === 'win32' && process.env.NODE_ENV !== 'production'
        ? join(homedir(), '.sispl-payroll', 'compliance')
        : '');
    if (!base || !isAbsolute(base))
      throw new ServiceUnavailableException(
        'Private compliance storage is not configured.',
      );
    const dir = resolve(base);
    if (
      process.platform !== 'win32' &&
      process.env.NODE_ENV === 'production' &&
      dir !== '/opt/sispl/compliance'
    )
      throw new ServiceUnavailableException('Invalid production storage path.');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const stat = await lstat(dir);
    const clean = (p: string) =>
      process.platform === 'win32' ? p.toLowerCase() : p;
    if (
      !stat.isDirectory() ||
      stat.isSymbolicLink() ||
      clean(await realpath(dir)) !== clean(dir) ||
      (process.platform !== 'win32' && (stat.mode & 0o077) !== 0)
    )
      throw new ServiceUnavailableException(
        'Check private storage permissions.',
      );
    return dir;
  }
  async write(bytes: Buffer) {
    const path = join(await this.directory(), randomUUID() + '.pdf');
    const handle = await open(path, 'wx', 0o600);
    try {
      try {
        await handle.writeFile(bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
    } catch (e) {
      await unlink(path).catch(() => undefined);
      throw e;
    }
    return { key: basename(path), discard: () => unlink(path) };
  }
  // Only called after a durable purge request. A retry can finish a
  // previously interrupted unlink without attempting a different path.
  async purge(key: string, sha: string) {
    if (!/^[0-9a-f-]{36}\.pdf$/.test(key))
      throw new NotFoundException('Invalid file key.');
    const path = join(await this.directory(), key);
    try {
      await lstat(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    await this.read(key, sha);
    await unlink(path);
  }
  async read(key: string, sha: string) {
    if (!/^[0-9a-f-]{36}\.pdf$/.test(key))
      throw new NotFoundException('Invalid file key.');
    const path = join(await this.directory(), key);
    const stat = await lstat(path).catch(() => null);
    if (!stat?.isFile() || stat.size > maxBytes)
      throw new NotFoundException('Stored file unavailable.');
    const handle = await open(path, 'r');
    try {
      const bytes = await handle.readFile();
      if (digest(bytes) !== sha)
        throw new ServiceUnavailableException(
          'Stored file integrity check failed.',
        );
      return pdfContent(bytes);
    } finally {
      await handle.close();
    }
  }
}
