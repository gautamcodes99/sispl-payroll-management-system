import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { read } from './reader.mjs';
import { parse } from './parse.mjs';
function sample(body, image) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 180] /Resources << /Font << /F 5 0 R >> /XObject << /Img 6 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /XObject /Subtype /Image /Width 960 /Height 360 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
      image.length +
      ' >>\nstream\n' +
      image.toString('latin1') +
      '\nendstream',
  ];
  let data = '%PDF-1.4\n',
    offsets = [];
  objects.forEach((o, i) => {
    offsets.push(data.length);
    data += i + 1 + ' 0 obj\n' + o + '\nendobj\n';
  });
  const start = data.length;
  data +=
    'xref\n0 7\n0000000000 65535 f \n' +
    offsets.map((i) => String(i).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n' +
    start +
    '\n%%EOF';
  return Buffer.from(data, 'latin1');
}
const canvas = createCanvas(960, 360);
const ctx = canvas.getContext('2d');
ctx.fillStyle = 'white';
ctx.fillRect(0, 0, 960, 360);
ctx.fillStyle = 'black';
ctx.font = '44px sans-serif';
ctx.fillText('Payment Date 13/01/2026', 50, 140);
ctx.fillText('Payment Status Success', 50, 230);
const image = canvas.toBuffer('image/jpeg', 95);
const direct = await read(
  sample(
    'BT /F 12 Tf 20 130 Td (Form GST PMT-06 CPIN: 123456789 Total Amount 500) Tj ET',
    image,
  ),
);
assert.equal(parse(direct).amount, 500);
assert.equal(parse(direct).paymentEvidence, false);
const scan = await read(sample('q 480 0 0 180 0 0 cm /Img Do Q', image));
assert.equal(scan.ocr, 1);
assert.match(
  scan.pages
    .flat()
    .map((t) => t[2])
    .join(' '),
  /Payment/i,
);
console.log('PASS - offline PDF text and OCR self-test');
