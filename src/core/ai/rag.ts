export interface DocumentPageSource {
  documentId: string;
  filename: string;
  pages: Array<{ pageNumber: number; text: string }>;
}

export interface RagChunk {
  documentId: string;
  filename: string;
  pageNumber: number;
  excerpt: string;
  score: number;
}

const STOPWORDS_PT = new Set([
  'para',
  'com',
  'dos',
  'das',
  'que',
  'uma',
  'sobre',
  'como',
  'caso',
  'pelo',
  'pela',
  'este',
  'esta',
  'isso',
  'entre',
  'mais',
  'qual',
  'quais',
]);

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokenizeQuery(query: string): string[] {
  return normalizeText(query)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOPWORDS_PT.has(t));
}

/**
 * Converte linhas de OCR (`pages_json` e `full_text`) em páginas numeradas para citação precisa.
 */
export function extractPagesFromOcrRow(
  documentId: string,
  filename: string,
  fullText: string,
  pagesJson: string,
): DocumentPageSource {
  try {
    const parsed: unknown = JSON.parse(pagesJson);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const pages: Array<{ pageNumber: number; text: string }> = [];
      parsed.forEach((entry, idx) => {
        if (entry && typeof entry === 'object') {
          const rec = entry as Record<string, unknown>;
          const rawPage = rec.pageNumber ?? rec.page ?? idx + 1;
          const pageNum = typeof rawPage === 'number' && rawPage > 0 ? rawPage : idx + 1;
          const text = typeof rec.text === 'string' ? rec.text.trim() : '';
          if (text) {
            pages.push({ pageNumber: pageNum, text });
          }
        }
      });
      if (pages.length > 0) {
        return { documentId, filename, pages };
      }
    }
  } catch {
    // Segue para fallback sobre fullText
  }

  const trimmed = fullText.trim();
  if (!trimmed) {
    return { documentId, filename, pages: [] };
  }

  // Segmentação determinística de fallback (~1.200 chars por bloco/página lógica)
  const chunkLen = 1200;
  const pages: Array<{ pageNumber: number; text: string }> = [];
  for (let offset = 0; offset < trimmed.length; offset += chunkLen) {
    pages.push({
      pageNumber: Math.floor(offset / chunkLen) + 1,
      text: trimmed.slice(offset, offset + chunkLen),
    });
  }
  return { documentId, filename, pages };
}

/**
 * Recupera os trechos mais relevantes por pontuação lexical sem acentos (RAG 100% local),
 * mantendo citação exata de arquivo e página.
 */
export function retrieveRelevantChunks(
  sources: DocumentPageSource[],
  query: string,
  maxChunks = 6,
): RagChunk[] {
  const tokens = tokenizeQuery(query);
  const candidates: RagChunk[] = [];

  for (const src of sources) {
    for (const page of src.pages) {
      const text = page.text.trim();
      if (!text) continue;
      const norm = normalizeText(text);
      let score = 0;
      for (const token of tokens) {
        let pos = norm.indexOf(token);
        while (pos !== -1) {
          score += 1;
          pos = norm.indexOf(token, pos + token.length);
        }
      }
      candidates.push({
        documentId: src.documentId,
        filename: src.filename,
        pageNumber: page.pageNumber,
        excerpt: text.slice(0, 1500),
        score,
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.pageNumber - b.pageNumber;
  });

  // Se consulta for genérica (ex.: resumo geral sem termos específicos), retorna os primeiros trechos por página
  return candidates.slice(0, maxChunks);
}
