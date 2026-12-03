import type { PDFDocumentProxy } from 'pdfjs-dist';

/**
 * Sumário do PDF (marcadores/"bookmarks"). Os autos baixados do PJe e de outros sistemas trazem um
 * marcador por peça; o visualizador os lista para o advogado saltar direto à petição, decisão etc.
 * Funções puras (sem pdf.js em tempo de execução) para poderem ser testadas isoladamente.
 */
/** Item do sumário (marcadores do PDF), já achatado com a profundidade. */
export interface OutlineEntry {
  title: string;
  depth: number;
  dest: unknown;
}

export interface RawOutlineNode {
  title?: string;
  dest?: unknown;
  items?: RawOutlineNode[];
}

/** Achata a árvore de marcadores (até `limit` itens e 6 níveis), preservando a ordem de leitura. */
export function flattenOutline(nodes: RawOutlineNode[] | null | undefined, limit = 3000): OutlineEntry[] {
  const out: OutlineEntry[] = [];
  const walk = (list: RawOutlineNode[], depth: number) => {
    for (const n of list) {
      if (out.length >= limit) return;
      const title = (n.title ?? '').replace(/\s+/g, ' ').trim();
      if (title) out.push({ title, depth, dest: n.dest ?? null });
      if (depth < 5 && Array.isArray(n.items) && n.items.length) walk(n.items, depth + 1);
    }
  };
  walk(nodes ?? [], 0);
  return out;
}

/** Resolve o destino de um marcador para o número da página (1-based) ou null. */
export async function resolveOutlinePage(
  doc: Pick<PDFDocumentProxy, 'getDestination' | 'getPageIndex'>,
  dest: unknown,
): Promise<number | null> {
  try {
    const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    if (!Array.isArray(explicit) || explicit.length === 0) return null;
    const target = explicit[0] as unknown;
    if (typeof target === 'number') return target + 1;
    if (target && typeof target === 'object') {
      const index = await doc.getPageIndex(target as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      return index + 1;
    }
    return null;
  } catch {
    return null;
  }
}
