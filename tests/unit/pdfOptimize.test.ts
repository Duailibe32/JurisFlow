import { PDFDocument, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { PdfService } from '@services/pdfService';

async function createTexturedPng(width: number, height: number, seedOffset: number): Promise<Buffer> {
  const raw = Buffer.allocUnsafe(width * height * 3);
  let seed = 1337 + seedOffset * 97;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const idx = (y * width + x) * 3;
      const band = ((x + y) >> 2) & 0x3f;
      const grain = (seed >>> 26) & 0x3f;
      raw[idx] = Math.min(255, 80 + band + grain);
      raw[idx + 1] = Math.min(255, 100 + ((x >> 3) & 0x3f) + grain);
      raw[idx + 2] = Math.min(255, 110 + ((y >> 3) & 0x3f) + grain);
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

async function createHeavyPngPdf(pageCount: number, imgWidth = 1200, imgHeight = 900): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < pageCount; i += 1) {
    const pngBuf = await createTexturedPng(imgWidth, imgHeight, i + 1);
    const embedded = await doc.embedPng(pngBuf);
    const page = doc.addPage([595.28, 841.89]);
    page.drawText(`Pagina sintetica ${i + 1} - Protocolo Judicial`, { x: 40, y: 800, size: 11, font });
    page.drawImage(embedded, { x: 40, y: 120, width: 515, height: 640 });
  }

  return Buffer.from(await doc.save());
}

describe('PdfService.optimizePdfForFiling', () => {
  it('compacta PDF com imagens PNG embutidas dentro do limite PJe (1,5 MB) com redução real', async () => {
    const pdfService = new PdfService();
    const heavyPdf = await createHeavyPngPdf(2, 1100, 820);
    expect(heavyPdf.length).toBeGreaterThan(500_000);

    const res = await pdfService.optimizePdfForFiling(heavyPdf, {
      preset: 'pje_1_5mb',
      splitIfExceedsLimit: true,
      convertToGrayscale: false,
      outputBaseName: 'Anexo Prova Sintetica',
    });

    expect(res.originalBytes).toBe(heavyPdf.length);
    expect(res.targetMaxMb).toBe(1.5);
    expect(res.finalTotalBytes).toBeLessThan(res.originalBytes * 0.6);
    expect(res.reductionPercent).toBeGreaterThan(40);
    expect(res.meetsLimit).toBe(true);
    expect(res.signatureWarning).toBeNull();
    expect(res.volumes.length).toBeGreaterThanOrEqual(1);

    const reopened = await PDFDocument.load(res.volumes[0]!.buffer);
    expect(reopened.getPageCount()).toBe(2);
  });

  it('recompacta JPEG embutido com tons de cinza quando convertToGrayscale=true', async () => {
    const pdfService = new PdfService();
    const pngSeed = await createTexturedPng(2000, 1400, 99);
    const largeJpg = await sharp(pngSeed).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer();

    const doc = await PDFDocument.create();
    const embedded = await doc.embedJpg(largeJpg);
    const page = doc.addPage([595.28, 841.89]);
    page.drawImage(embedded, { x: 20, y: 80, width: 555, height: 680 });
    const srcPdf = Buffer.from(await doc.save());

    const res = await pdfService.optimizePdfForFiling(srcPdf, {
      preset: 'eproc_3mb',
      splitIfExceedsLimit: false,
      convertToGrayscale: true,
      outputBaseName: 'Documento Digitalizado',
    });

    expect(res.finalTotalBytes).toBeLessThan(srcPdf.length * 0.5);
    expect(res.meetsLimit).toBe(true);
    expect(res.volumes).toHaveLength(1);
  });

  it('divide automaticamente em volumes quando mesmo comprimido excede o limite customizado', async () => {
    const pdfService = new PdfService();
    const multiPageHeavy = await createHeavyPngPdf(6, 950, 720);

    const res = await pdfService.optimizePdfForFiling(multiPageHeavy, {
      preset: 'custom',
      customMaxSizeMb: 0.25,
      splitIfExceedsLimit: true,
      convertToGrayscale: false,
      outputBaseName: 'Processo Integral',
    });

    expect(res.targetMaxBytes).toBe(250_000);
    expect(res.volumes.length).toBeGreaterThanOrEqual(2);
    expect(res.meetsLimit).toBe(true);

    let totalPages = 0;
    for (const vol of res.volumes) {
      expect(vol.withinLimit).toBe(true);
      expect(vol.byteSize).toBeLessThanOrEqual(250_000);
      const loaded = await PDFDocument.load(vol.buffer);
      expect(loaded.getPageCount()).toBe(vol.pageCount);
      totalPages += vol.pageCount;
    }
    expect(totalPages).toBe(6);
  });

  it('emite aviso quando o PDF original contém marcador de assinatura digital', async () => {
    const pdfService = new PdfService();
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595.28, 841.89]);
    page.drawText('Peticao assinada digitalmente (teste sintetico)', { x: 48, y: 760, size: 12, font });
    const baseBuf = Buffer.from(await doc.save());
    const signedBuf = Buffer.concat([
      baseBuf,
      Buffer.from('\n% /Type /Sig /ByteRange [0 100 200 50]\n', 'latin1'),
    ]);

    const res = await pdfService.optimizePdfForFiling(signedBuf, {
      preset: 'inss_5mb',
      splitIfExceedsLimit: true,
      convertToGrayscale: false,
      outputBaseName: 'Peticao Assinada',
    });

    expect(res.signatureWarning).toBeTruthy();
    expect(res.signatureWarning).toContain('assinatura digital');
  });
});
