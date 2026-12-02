import { describe, expect, it } from 'vitest';
import PizZip from 'pizzip';
import { parseDocxLetterhead } from '@core/templates/docxLetterheadParser';
import { mergeLetterheadMargins, readImagePixelSize } from '@core/templates/studioExporter';
import { detectMarginsFromGrayscale } from '@services/letterheadMarginDetector';
import { PNG_1x1, buildSyntheticLetterheadDocx } from '../fixtures/syntheticLetterhead';

describe('Papel timbrado do Word e margens', () => {
  it('lê imagens do cabeçalho, marca d\'água e rodapé com posição em mm', () => {
    const layout = parseDocxLetterhead(new PizZip(buildSyntheticLetterheadDocx()));
    expect(layout.margins.topMm).toBeCloseTo(45, 0);
    expect(layout.images).toHaveLength(3);
    const header = layout.images.find((i) => i.zipPath === 'word/media/image1.png')!;
    expect(header).toMatchObject({ part: 'header', xMm: 0, yMm: 0, widthMm: 210, heightMm: 39, isWatermark: false });
    const mark = layout.images.find((i) => i.zipPath === 'word/media/image2.png')!;
    expect(mark.isWatermark).toBe(true);
    expect(mark.xMm + mark.widthMm / 2).toBeCloseTo(105, 0); // centralizada
    const footer = layout.images.find((i) => i.zipPath === 'word/media/image3.png')!;
    expect(footer.part).toBe('footer');
    expect(footer.yMm + footer.heightMm).toBeLessThanOrEqual(297.1);
    expect(footer.yMm).toBeGreaterThan(270);
    // Caminho que tenta sair de word/ é ignorado
    expect(layout.images.some((i) => i.zipPath.includes('fora'))).toBe(false);
  });

  it('mede cabeçalho e rodapé de um timbrado em imagem', () => {
    const w = 210;
    const h = 297; // 1 px = 1 mm
    const px = new Uint8Array(w * h).fill(255);
    const paint = (y0: number, y1: number) => {
      for (let y = y0; y < y1; y += 1) for (let x = 30; x < 180; x += 1) px[y * w + x] = 40;
    };
    paint(5, 38); // cabeçalho até 38 mm
    paint(280, 292); // rodapé a partir de 280 mm
    const m = detectMarginsFromGrayscale(px, w, h)!;
    expect(m.topMm).toBe(44); // 38 + 6 de folga
    expect(m.bottomMm).toBe(23); // 297 - 280 + 6
    expect(detectMarginsFromGrayscale(new Uint8Array(w * h).fill(255), w, h)).toBeNull();
    expect(detectMarginsFromGrayscale(new Uint8Array(w * h).fill(30), w, h)).toBeNull(); // fundo todo pintado
  });

  it('texto nunca fica por cima do timbrado e lê tamanho de PNG', () => {
    expect(mergeLetterheadMargins({ top: 28, right: 22, bottom: 24, left: 25 }, { top: 45, right: 25, bottom: 19, left: 25 })).toEqual({
      top: 45,
      right: 22,
      bottom: 24,
      left: 25,
    });
    expect(mergeLetterheadMargins(undefined, null)).toEqual({ top: 28, right: 22, bottom: 24, left: 25 });
    expect(readImagePixelSize(PNG_1x1)).toEqual({ width: 1, height: 1 });
    expect(readImagePixelSize(Buffer.from('nada'))).toBeNull();
  });
});
