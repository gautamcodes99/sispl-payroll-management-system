import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { createWorker, PSM } from 'tesseract.js';
import eng from '@tesseract.js-data/eng';
export async function read(data) {
  const task = getDocument({
    data: new Uint8Array(data),
    isEvalSupported: false,
    verbosity: 0,
    maxImageSize: 16000000,
    useSystemFonts: false,
    isOffscreenCanvasSupported: false,
  });
  let worker;
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 200) throw Error('page limit');
    const pages = [];
    let size = 0,
      ocr = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i),
        viewport = page.getViewport({ scale: 1 });
      const lines = [];
      const { items } = await page.getTextContent();
      for (const item of items) {
        if (!item.str?.trim()) continue;
        const [x, y] = viewport.convertToViewportPoint(
          item.transform[4],
          item.transform[5],
        );
        lines.push([Math.round(x), Math.round(y), item.str.trim()]);
      }
      if (lines.join('').length < 16) {
        if (++ocr > 5) throw Error('OCR page limit');
        const v = page.getViewport({
          scale: Math.min(4, 3100 / Math.max(viewport.width, viewport.height)),
        });
        const canvas = createCanvas(Math.ceil(v.width), Math.ceil(v.height));
        await page.render({
          canvasContext: canvas.getContext('2d'),
          viewport: v,
          canvas,
        }).promise;
        worker ??= await createWorker('eng', 1, {
          langPath: eng.langPath,
          gzip: true,
          cacheMethod: 'none',
        });
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
        const { data: result } = await worker.recognize(
          canvas.toBuffer('image/png'),
        );
        lines.length = 0;
        result.text.split('\n').forEach((s, j) => lines.push([0, j * 10, s]));
      }
      size += lines.length;
      if (size > 180000) throw Error('text limit');
      pages.push(lines.sort((a, b) => a[1] - b[1] || a[0] - b[0]));
      page.cleanup();
    }
    return { pages, ocr };
  } finally {
    await worker?.terminate();
    await task.destroy();
  }
}
