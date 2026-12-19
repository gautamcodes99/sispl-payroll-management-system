import { BadRequestException } from '@nestjs/common';

export const EMPLOYEE_PHOTO_MAX_BYTES = 200 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/**
 * Reuses Employee.photo as an authenticated API data URL. No file paths or
 * remote URLs are accepted on write. Blank/null explicitly removes the photo;
 * omitted photo leaves an existing record untouched.
 */
export function normalizeEmployeePhoto(
  photo: string | null | undefined,
): string | null | undefined {
  if (photo === undefined) return undefined;
  if (photo === null || photo === '') return null;

  const invalid = () =>
    new BadRequestException('Employee photo must be a valid JPG, JPEG or PNG image.');
  if (typeof photo !== 'string') throw invalid();

  // Reject oversized encoded input before allocating a decoded buffer.
  const maxEncodedLength = 4 * Math.ceil(EMPLOYEE_PHOTO_MAX_BYTES / 3);
  if (photo.length > maxEncodedLength + 32) {
    throw new BadRequestException('Employee photo must not exceed 200 KB.');
  }

  const match = /^data:image\/(jpeg|jpg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
  if (!match) throw invalid();
  const [, format, encoded] = match;
  if (encoded.length > maxEncodedLength) {
    throw new BadRequestException('Employee photo must not exceed 200 KB.');
  }
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > EMPLOYEE_PHOTO_MAX_BYTES) {
    throw new BadRequestException('Employee photo must not exceed 200 KB.');
  }
  if (bytes.toString('base64') !== encoded) throw invalid();

  // Check that decoded bytes agree with the declared image type. Never
  // accept SVG, HTML, arbitrary URLs, or executable data as an employee photo.
  const png =
    bytes.length >= 45 &&
    bytes.subarray(0, 8).equals(PNG_SIGNATURE) &&
    bytes.readUInt32BE(8) === 13 &&
    bytes.subarray(12, 16).toString('ascii') === 'IHDR' &&
    bytes.readUInt32BE(16) > 0 &&
    bytes.readUInt32BE(20) > 0 &&
    bytes.subarray(-12, -4).equals(Buffer.from([0, 0, 0, 0, 73, 69, 78, 68]));
  const jpeg =
    bytes.length >= 5 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff &&
    bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
  if (format === 'png' ? !png : !jpeg) throw invalid();
  return `data:image/${format === 'png' ? 'png' : 'jpeg'};base64,${encoded}`;
}
