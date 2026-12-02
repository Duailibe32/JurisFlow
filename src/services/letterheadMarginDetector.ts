import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';

/**
 * Mede onde termina o cabeçalho e onde começa o rodapé de um papel timbrado (PDF/PNG/JPG),
 * para o texto do documento não ficar por cima deles.
 *
 * Tudo roda localmente, em baixa resolução, e o arquivo original não é alterado.
 */

const A4_HEIGHT_MM = 297;
const ANALYSIS_WIDTH_PX = 320;
const SAFETY_GAP_MM = 6;

export interface DetectedLetterheadMargins {
  topMm: number;
  bottomMm: number;
}

/** Analisa uma imagem em tons de cinza (1 byte por pixel). Exportada para teste. */
export function detectMarginsFromGrayscale(
  pixels: Uint8Array,
  width: number,
  height: number,
): DetectedLetterheadMargins | null {
  if (width < 10 || height < 10 || pixels.length < width * height) return null;
  // Só o miolo horizontal: bordas laterais decorativas não contam como cabeçalho/rodapé.
  const x0 = Math.floor(width * 0.12);
  const x1 = Math.ceil(width * 0.88);
  const minInk = Math.max(1, Math.floor((x1 - x0) * 0.004));
  const rowHasInk = (y: number): boolean => {
    let ink = 0;
    const off = y * width;
    for (let x = x0; x < x1; x += 1) {
      if (pixels[off + x]! < 225) {
        ink += 1;
        if (ink >= minInk) return true;
      }
    }
    return false;
  };

  const mmPerRow = A4_HEIGHT_MM / height;
  const headerWindowEnd = Math.floor(height * 0.35);
  const footerWindowStart = Math.floor(height * 0.7);

  let headerInkRows = 0;
  let lastHeaderInk = -1;
  for (let y = 0; y < headerWindowEnd; y += 1) {
    if (rowHasInk(y)) {
      headerInkRows += 1;
      lastHeaderInk = y;
    }
  }
  let footerInkRows = 0;
  let firstFooterInk = -1;
  for (let y = height - 1; y >= footerWindowStart; y -= 1) {
    if (rowHasInk(y)) {
      footerInkRows += 1;
      firstFooterInk = y;
    }
  }

  // Fundo inteiro texturizado/colorido: não dá para separar cabeçalho de corpo.
  if (headerInkRows > headerWindowEnd * 0.9 && footerInkRows > (height - footerWindowStart) * 0.9) {
    return null;
  }
  if (lastHeaderInk < 0 && firstFooterInk < 0) return null;

  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const topMm = lastHeaderInk >= 0 ? clamp((lastHeaderInk + 1) * mmPerRow + SAFETY_GAP_MM, 15, 90) : 25;
  const bottomMm =
    firstFooterInk >= 0 ? clamp((height - firstFooterInk) * mmPerRow + SAFETY_GAP_MM, 15, 80) : 20;
  return { topMm: Math.round(topMm), bottomMm: Math.round(bottomMm) };
}

async function grayscaleFromImage(buffer: Buffer): Promise<{ data: Uint8Array; width: number; height: number }> {
  const { data, info } = await sharp(buffer, { limitInputPixels: 80_000_000 })
    .flatten({ background: '#ffffff' })
    // Estica para a proporção A4, como o fundo é desenhado na página.
    .resize({ width: ANALYSIS_WIDTH_PX, height: Math.round((ANALYSIS_WIDTH_PX * 297) / 210), fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
}

async function renderPdfFirstPagePng(buffer: Buffer): Promise<Buffer> {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const rawWorkerFile = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
  const unpackedWorkerFile = rawWorkerFile.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
  const workerFile = fs.existsSync(unpackedWorkerFile) ? unpackedWorkerFile : rawWorkerFile;
  pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(workerFile).href;

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    enableXfa: false,
  });
  try {
    const doc = await loadingTask.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: ANALYSIS_WIDTH_PX / Math.max(1, base.width) });
    type Page = typeof page;
    type Surface = {
      canvas: { toBuffer(mime: 'image/png'): Buffer };
      context: NonNullable<Parameters<Page['render']>[0]['canvasContext']>;
    };
    const factory = doc.canvasFactory as {
      create(width: number, height: number): Surface;
      destroy(surface: Surface): void;
    };
    const surface = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
    try {
      await page.render({ canvas: null, canvasContext: surface.context, viewport, background: '#ffffff' }).promise;
      return surface.canvas.toBuffer('image/png');
    } finally {
      factory.destroy(surface);
    }
  } finally {
    await loadingTask.destroy();
  }
}

/** Devolve null quando não for possível medir (o chamador mantém as margens padrão). */
export async function detectLetterheadMargins(
  buffer: Buffer,
  kind: 'pdf' | 'image',
): Promise<DetectedLetterheadMargins | null> {
  try {
    const imageBuffer = kind === 'pdf' ? await renderPdfFirstPagePng(buffer) : buffer;
    const gray = await grayscaleFromImage(imageBuffer);
    return detectMarginsFromGrayscale(gray.data, gray.width, gray.height);
  } catch {
    return null;
  }
}
