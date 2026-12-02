import path from 'node:path';
import type PizZip from 'pizzip';

/**
 * Lê um papel timbrado feito no Word (.docx) e devolve as imagens do cabeçalho/rodapé
 * (inclusive marca d'água) com posição e tamanho na página em milímetros, mais as margens.
 *
 * Só lê XML com expressões regulares simples (sem dependências novas). O DOCX original
 * nunca é alterado.
 */

const EMU_PER_MM = 36_000;
const TWIP_PER_MM = 1440 / 25.4;
const PT_PER_MM = 72 / 25.4;
/** Altura aproximada de uma linha vazia de cabeçalho/rodapé (11 pt * 1,15). */
const EMPTY_PARAGRAPH_MM = 4.5;

export interface DocxLetterheadImage {
  /** Caminho da imagem dentro do zip (ex.: word/media/image1.png). */
  zipPath: string;
  extension: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  /** Marca d'água (VML) ou imagem "atrás do texto". */
  isWatermark: boolean;
  part: 'header' | 'footer';
}

export interface DocxLetterheadLayout {
  pageWidthMm: number;
  pageHeightMm: number;
  margins: { topMm: number; rightMm: number; bottomMm: number; leftMm: number };
  images: DocxLetterheadImage[];
  /** Texto encontrado nos cabeçalhos/rodapés (para quem não usa imagem). */
  headerText: string;
  footerText: string;
}

const SUPPORTED_IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg']);

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\b${name.replace(':', '\\:')}="([^"]*)"`).exec(tag);
  return m ? m[1]! : null;
}

function num(value: string | null, fallback: number): number {
  if (value === null) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

function readRels(zip: PizZip, relsPath: string, baseDir: string): Map<string, string> {
  const out = new Map<string, string>();
  const xml = zip.file(relsPath)?.asText();
  if (!xml) return out;
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const tag = m[0];
    const id = attr(tag, 'Id');
    const target = attr(tag, 'Target');
    if (!id || !target || attr(tag, 'TargetMode') === 'External') continue;
    // Resolve caminho relativo dentro do pacote, sem permitir sair de "word/".
    const resolved = path.posix.normalize(path.posix.join(baseDir, target));
    if (resolved.startsWith('..') || path.posix.isAbsolute(resolved)) continue;
    out.set(id, resolved);
  }
  return out;
}

function extractText(xml: string): string {
  return [...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)]
    .map((p) => [...p[0].matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map((t) => t[1]).join(''))
    .map((t) => t.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' • ');
}

interface PartContext {
  part: 'header' | 'footer';
  pageW: number;
  pageH: number;
  margins: DocxLetterheadLayout['margins'];
  headerDistMm: number;
  footerDistMm: number;
}

/** Posição de referência (mm, a partir do topo/esquerda da página) para cada "relativeFrom". */
function horizontalBase(rel: string | null, ctx: PartContext): number {
  switch (rel) {
    case 'page':
      return 0;
    case 'leftMargin':
      return 0;
    case 'rightMargin':
      return ctx.pageW - ctx.margins.rightMm;
    default: // margin, column, character, insideMargin...
      return ctx.margins.leftMm;
  }
}

function verticalBase(rel: string | null, ctx: PartContext): number {
  const paragraphTop =
    ctx.part === 'header' ? ctx.headerDistMm : ctx.pageH - ctx.footerDistMm - EMPTY_PARAGRAPH_MM;
  switch (rel) {
    case 'page':
      return 0;
    case 'topMargin':
      return 0;
    case 'margin':
      return ctx.margins.topMm;
    case 'bottomMargin':
      return ctx.pageH - ctx.margins.bottomMm;
    default: // paragraph, line
      return paragraphTop;
  }
}

function alignPosition(align: string, base: number, span: number, size: number): number {
  if (align === 'center') return base + (span - size) / 2;
  if (align === 'right' || align === 'bottom' || align === 'outside') return base + span - size;
  return base;
}

function spanFor(rel: string | null, ctx: PartContext, axis: 'h' | 'v'): number {
  if (axis === 'h') {
    if (rel === 'page') return ctx.pageW;
    return ctx.pageW - ctx.margins.leftMm - ctx.margins.rightMm;
  }
  if (rel === 'page') return ctx.pageH;
  return ctx.pageH - ctx.margins.topMm - ctx.margins.bottomMm;
}

function parseDrawingImages(
  xml: string,
  rels: Map<string, string>,
  ctx: PartContext,
): DocxLetterheadImage[] {
  const images: DocxLetterheadImage[] = [];

  // DrawingML: <wp:anchor> (flutuante) e <wp:inline> (na linha).
  for (const m of xml.matchAll(/<wp:(anchor|inline)\b([^>]*)>([\s\S]*?)<\/wp:\1>/g)) {
    const kind = m[1]!;
    const openTag = `<wp:${kind}${m[2]}>`;
    const body = m[3]!;
    const blip = /<a:blip\b[^>]*r:embed="([^"]+)"/.exec(body);
    const extent = /<wp:extent\b[^>]*>/.exec(body);
    if (!blip || !extent) continue;
    const target = rels.get(blip[1]!);
    if (!target) continue;
    const ext = path.posix.extname(target).toLowerCase();
    if (!SUPPORTED_IMAGE_EXT.has(ext)) continue;

    const widthMm = num(attr(extent[0], 'cx'), 0) / EMU_PER_MM;
    const heightMm = num(attr(extent[0], 'cy'), 0) / EMU_PER_MM;
    if (widthMm <= 0 || heightMm <= 0) continue;

    let xMm: number;
    let yMm: number;
    if (kind === 'anchor') {
      const posH = /<wp:positionH\b([^>]*)>([\s\S]*?)<\/wp:positionH>/.exec(body);
      const posV = /<wp:positionV\b([^>]*)>([\s\S]*?)<\/wp:positionV>/.exec(body);
      const relH = posH ? attr(posH[1]!, 'relativeFrom') : null;
      const relV = posV ? attr(posV[1]!, 'relativeFrom') : null;
      const baseH = horizontalBase(relH, ctx);
      const baseV = verticalBase(relV, ctx);
      const offH = posH ? /<wp:posOffset>(-?\d+)<\/wp:posOffset>/.exec(posH[2]!) : null;
      const offV = posV ? /<wp:posOffset>(-?\d+)<\/wp:posOffset>/.exec(posV[2]!) : null;
      const alH = posH ? /<wp:align>(\w+)<\/wp:align>/.exec(posH[2]!) : null;
      const alV = posV ? /<wp:align>(\w+)<\/wp:align>/.exec(posV[2]!) : null;
      xMm = alH
        ? alignPosition(alH[1]!, baseH, spanFor(relH, ctx, 'h'), widthMm)
        : baseH + num(offH?.[1] ?? null, 0) / EMU_PER_MM;
      yMm = alV
        ? alignPosition(alV[1]!, baseV, spanFor(relV, ctx, 'v'), heightMm)
        : baseV + num(offV?.[1] ?? null, 0) / EMU_PER_MM;
    } else {
      xMm = ctx.margins.leftMm;
      yMm = ctx.part === 'header' ? ctx.headerDistMm : ctx.pageH - ctx.footerDistMm - heightMm;
    }

    // Imagens de rodapé ancoradas ao parágrafo podem "passar" do fim da página por arredondamento.
    if (yMm + heightMm > ctx.pageH) yMm = Math.max(0, ctx.pageH - heightMm);

    images.push({
      zipPath: target,
      extension: ext,
      xMm: round(xMm),
      yMm: round(yMm),
      widthMm: round(widthMm),
      heightMm: round(heightMm),
      isWatermark: attr(openTag, 'behindDoc') === '1' && widthMm < ctx.pageW * 0.6 && heightMm > ctx.pageH * 0.15,
      part: ctx.part,
    });
  }

  // VML (marca d'água "Imagem" do Word e documentos antigos).
  for (const m of xml.matchAll(/<v:shape\b([^>]*)>([\s\S]*?)<\/v:shape>/g)) {
    const style = attr(`<x${m[1]}>`, 'style') ?? '';
    const imageData = /<v:imagedata\b[^>]*r:id="([^"]+)"/.exec(m[2]!);
    if (!imageData) continue;
    const target = rels.get(imageData[1]!);
    if (!target) continue;
    const ext = path.posix.extname(target).toLowerCase();
    if (!SUPPORTED_IMAGE_EXT.has(ext)) continue;

    const css = new Map<string, string>();
    for (const decl of style.split(';')) {
      const [k, v] = decl.split(':');
      if (k && v) css.set(k.trim().toLowerCase(), v.trim().toLowerCase());
    }
    const toMm = (v: string | undefined): number => {
      if (!v) return 0;
      const n = parseFloat(v);
      if (!Number.isFinite(n)) return 0;
      if (v.endsWith('mm')) return n;
      if (v.endsWith('cm')) return n * 10;
      if (v.endsWith('in')) return n * 25.4;
      return n / PT_PER_MM; // pt (padrão do Word)
    };
    const widthMm = toMm(css.get('width'));
    const heightMm = toMm(css.get('height'));
    if (widthMm <= 0 || heightMm <= 0) continue;

    const relH = css.get('mso-position-horizontal-relative') ?? 'margin';
    const relV = css.get('mso-position-vertical-relative') ?? 'margin';
    const alignH = css.get('mso-position-horizontal');
    const alignV = css.get('mso-position-vertical');
    const baseH = relH === 'page' ? 0 : ctx.margins.leftMm;
    const baseV = relV === 'page' ? 0 : relV === 'margin' ? ctx.margins.topMm : verticalBase(relV, ctx);
    const xMm = alignH
      ? alignPosition(alignH, baseH, spanFor(relH, ctx, 'h'), widthMm)
      : baseH + toMm(css.get('margin-left'));
    const yMm = alignV
      ? alignPosition(alignV, baseV, spanFor(relV, ctx, 'v'), heightMm)
      : baseV + toMm(css.get('margin-top'));

    images.push({
      zipPath: target,
      extension: ext,
      xMm: round(xMm),
      yMm: round(yMm),
      widthMm: round(widthMm),
      heightMm: round(heightMm),
      isWatermark: true,
      part: ctx.part,
    });
  }

  return images;
}

export function parseDocxLetterhead(zip: PizZip): DocxLetterheadLayout {
  const docXml = zip.file('word/document.xml')?.asText() ?? '';
  const sectPrs = [...docXml.matchAll(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g)].map((m) => m[0]);
  // A última seção é a que vale para o corpo principal.
  const sect = sectPrs[sectPrs.length - 1] ?? '';

  const pgSz = /<w:pgSz\b[^>]*>/.exec(sect)?.[0] ?? '';
  const pgMar = /<w:pgMar\b[^>]*>/.exec(sect)?.[0] ?? '';
  const pageW = num(attr(pgSz, 'w:w'), 11906) / TWIP_PER_MM;
  const pageH = num(attr(pgSz, 'w:h'), 16838) / TWIP_PER_MM;
  const margins = {
    topMm: round(Math.abs(num(attr(pgMar, 'w:top'), 1417)) / TWIP_PER_MM),
    rightMm: round(num(attr(pgMar, 'w:right'), 1134) / TWIP_PER_MM),
    bottomMm: round(Math.abs(num(attr(pgMar, 'w:bottom'), 1134)) / TWIP_PER_MM),
    leftMm: round(num(attr(pgMar, 'w:left'), 1701) / TWIP_PER_MM),
  };
  const headerDistMm = num(attr(pgMar, 'w:header'), 709) / TWIP_PER_MM;
  const footerDistMm = num(attr(pgMar, 'w:footer'), 709) / TWIP_PER_MM;

  const docRels = readRels(zip, 'word/_rels/document.xml.rels', 'word');
  const pickRef = (kind: 'header' | 'footer'): string | null => {
    const refs = [...sect.matchAll(new RegExp(`<w:${kind}Reference\\b[^>]*>`, 'g'))].map((m) => m[0]);
    const preferred =
      refs.find((r) => attr(r, 'w:type') === 'default') ?? refs.find((r) => attr(r, 'w:type') === 'first') ?? refs[0];
    const rid = preferred ? attr(preferred, 'r:id') : null;
    return rid ? (docRels.get(rid) ?? null) : null;
  };

  const images: DocxLetterheadImage[] = [];
  let headerText = '';
  let footerText = '';
  for (const part of ['header', 'footer'] as const) {
    const partPath = pickRef(part);
    if (!partPath) continue;
    const xml = zip.file(partPath)?.asText();
    if (!xml) continue;
    const rels = readRels(
      zip,
      path.posix.join(path.posix.dirname(partPath), '_rels', `${path.posix.basename(partPath)}.rels`),
      path.posix.dirname(partPath),
    );
    images.push(
      ...parseDrawingImages(xml, rels, {
        part,
        pageW,
        pageH,
        margins,
        headerDistMm,
        footerDistMm,
      }),
    );
    if (part === 'header') headerText = extractText(xml);
    else footerText = extractText(xml);
  }

  return {
    pageWidthMm: round(pageW),
    pageHeightMm: round(pageH),
    margins,
    images,
    headerText,
    footerText,
  };
}
