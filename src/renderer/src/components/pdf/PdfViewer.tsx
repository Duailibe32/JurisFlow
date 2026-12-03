import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns2,
  Expand,
  FileText,
  Info,
  ListTree,
  Maximize,
  MoveHorizontal,
  MoveVertical,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCw,
  Rows3,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { cn } from '../../lib/cn';
import { flattenOutline, resolveOutlinePage, type OutlineEntry, type RawOutlineNode } from './pdfOutline';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Visualizador PDF JurisFlow 1.5.0.
 *
 * Causa raiz da página "achatada" (rc.1): o <canvas> não tinha largura/altura CSS e ficava dentro
 * de um contêiner `display:flex` com `max-height`; o item flex era esticado/comprimido no eixo
 * vertical (`align-items: stretch`) enquanto a largura permanecia intrínseca, distorcendo a página.
 * Além disso o bitmap era desenhado a 1× (sem devicePixelRatio), deixando o texto pequeno e borrado.
 *
 * Agora cada página tem caixa CSS calculada a partir do próprio viewport (MediaBox/CropBox + /Rotate),
 * o bitmap usa DPR com teto de memória, e o contêiner nunca estica a página.
 */

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
/** Limite de pixels por canvas (~ 64 MB RGBA) para não estourar memória em zoom alto. */
const MAX_CANVAS_PIXELS = 16_000_000;
/** 1 unidade PDF (pt) = 1/72 pol; CSS px = 1/96 pol. "Tamanho real" = 96/72. */
const CSS_PER_PT = 96 / 72;
const PAGE_GAP = 16;

type FitMode = 'width' | 'height' | 'page' | 'actual' | 'custom';

const FIT_PREF_KEY = 'jurisflow.pdfViewer.fit';
const ZOOM_PREF_KEY = 'jurisflow.pdfViewer.zoom';
/** Páginas medidas por lote ao abrir PDFs grandes (autos processuais com centenas de páginas). */
const SIZE_BATCH = 40;

function readFitPreference(): { fit: FitMode; zoom: number } {
  try {
    const fit = window.localStorage.getItem(FIT_PREF_KEY);
    const zoom = Number(window.localStorage.getItem(ZOOM_PREF_KEY));
    const validFit: FitMode = fit === 'width' || fit === 'height' || fit === 'page' || fit === 'actual' || fit === 'custom' ? fit : 'width';
    return { fit: validFit, zoom: Number.isFinite(zoom) && zoom >= ZOOM_MIN && zoom <= ZOOM_MAX ? zoom : 1 };
  } catch {
    return { fit: 'width', zoom: 1 };
  }
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function normalizeSearch(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

interface PageSize {
  /** Tamanho em pt já considerando /Rotate da página (rotação do arquivo). */
  w: number;
  h: number;
}

/** Calcula a escala pdf.js (1 = 72 dpi) a partir do modo de ajuste. Nunca distorce: mesma escala nos dois eixos. */
export function computeFitScale(
  mode: FitMode,
  page: PageSize,
  box: { w: number; h: number },
  custom: number,
): number {
  const availW = Math.max(80, box.w - 48);
  const availH = Math.max(80, box.h - 32);
  let s: number;
  switch (mode) {
    case 'width':
      s = availW / page.w;
      break;
    case 'height':
      s = availH / page.h;
      break;
    case 'page':
      s = Math.min(availW / page.w, availH / page.h);
      break;
    case 'actual':
      s = CSS_PER_PT;
      break;
    default:
      s = custom * CSS_PER_PT;
  }
  return Math.min(ZOOM_MAX * CSS_PER_PT, Math.max(ZOOM_MIN * CSS_PER_PT, s));
}

function PdfPage({
  doc,
  pageNumber,
  size,
  scale,
  rotation,
  shouldRender,
  query,
  activeHit,
  onTextReady,
}: {
  doc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  size: PageSize;
  scale: number;
  rotation: number;
  shouldRender: boolean;
  query: string;
  activeHit: boolean;
  onTextReady?: (page: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);
  // Estado derivado por chave de renderização: nenhum setState síncrono dentro do efeito.
  const renderKey = `${pageNumber}|${scale}|${rotation}`;
  const [result, setResult] = useState<{ key: string; status: 'done' | 'error' } | null>(null);
  const state: 'idle' | 'rendering' | 'done' | 'error' = !shouldRender
    ? 'idle'
    : result?.key === renderKey
      ? result.status
      : 'rendering';

  const swap = rotation % 180 !== 0;
  const cssW = Math.round((swap ? size.h : size.w) * scale);
  const cssH = Math.round((swap ? size.w : size.h) * scale);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!shouldRender) {
      // Libera memória de páginas distantes.
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      if (textRef.current) textRef.current.replaceChildren();
      return;
    }
    let cancelled = false;
    let task: pdfjsLib.RenderTask | null = null;
    let textLayer: pdfjsLib.TextLayer | null = null;
    const key = `${pageNumber}|${scale}|${rotation}`;
    void (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled || !canvas) return;
        const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
        const dprWanted = window.devicePixelRatio || 1;
        const pixelBudget = Math.sqrt(
          MAX_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height),
        );
        const dpr = Math.max(0.5, Math.min(dprWanted, pixelBudget));
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;
        task = page.render({
          canvasContext: ctx,
          canvas,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        await task.promise;
        if (cancelled) return;
        const textDiv = textRef.current;
        if (textDiv) {
          textDiv.replaceChildren();
          textDiv.style.setProperty('--total-scale-factor', String(scale));
          textLayer = new pdfjsLib.TextLayer({
            textContentSource: page.streamTextContent(),
            container: textDiv,
            viewport,
          });
          await textLayer.render();
          if (!cancelled) onTextReady?.(pageNumber);
        }
        if (!cancelled) setResult({ key, status: 'done' });
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (!/cancel/i.test(msg)) setResult({ key, status: 'error' });
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      textLayer?.cancel();
    };
  }, [doc, pageNumber, scale, rotation, shouldRender, onTextReady]);

  // Destaque das ocorrências na camada de texto (por trecho de texto).
  useEffect(() => {
    const div = textRef.current;
    if (!div) return;
    const q = normalizeSearch(query.trim());
    for (const span of Array.from(div.querySelectorAll('span'))) {
      const hit = q.length >= 2 && normalizeSearch(span.textContent ?? '').includes(q);
      span.classList.toggle('jf-hit', hit);
      span.classList.toggle('jf-hit-active', hit && activeHit);
    }
  }, [query, activeHit, state]);

  return (
    <div
      data-page={pageNumber}
      className="jf-pdf-page relative shrink-0 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.18),0_6px_18px_rgba(15,23,42,0.08)]"
      style={{ width: cssW, height: cssH }}
      aria-label={`Página ${pageNumber}`}
    >
      <canvas ref={canvasRef} className="block" aria-hidden="true" />
      <div ref={textRef} className="textLayer jf-text-layer" />
      {state !== 'done' && (
        <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-400">
          {state === 'error'
            ? 'Falha ao renderizar esta página'
            : shouldRender
              ? 'Renderizando…'
              : `Página ${pageNumber}`}
        </div>
      )}
    </div>
  );
}

function Thumb({
  doc,
  pageNumber,
  size,
  active,
  visible,
  rotation,
  onClick,
}: {
  doc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  size: PageSize;
  active: boolean;
  visible: boolean;
  rotation: number;
  onClick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const swap = rotation % 180 !== 0;
  const pageW = swap ? size.h : size.w;
  const pageH = swap ? size.w : size.h;
  const width = 108;
  const scale = width / pageW;
  const height = Math.round(pageH * scale);
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task: pdfjsLib.RenderTask | null = null;
    void (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        const canvas = ref.current;
        if (cancelled || !canvas) return;
        const vp = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;
        task = page.render({ canvasContext: ctx, canvas, viewport: vp });
        await task.promise;
      } catch {
        // miniatura é opcional; falhas não bloqueiam a leitura
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageNumber, scale, visible, rotation]);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Ir para a página ${pageNumber}`}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex w-full flex-col items-center gap-1 rounded-md p-1.5 text-[10px] transition-colors',
        active
          ? 'bg-[#D6B47A]/25 text-[var(--text-primary)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]',
      )}
    >
      <canvas
        ref={ref}
        style={{ width, height }}
        className={cn('bg-white shadow-sm', active && 'outline outline-2 outline-[#D6B47A]')}
      />
      {pageNumber}
    </button>
  );
}

export function PdfViewer({
  base64Data,
  fileName,
  ocrText,
  compact = false,
}: {
  base64Data: string;
  fileName?: string;
  ocrText?: string;
  compact?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [doc, setDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fit, setFit] = useState<FitMode>(() => readFitPreference().fit);
  const [customZoom, setCustomZoom] = useState(() => readFitPreference().zoom);
  const [rotation, setRotation] = useState(0);
  const [continuous, setContinuous] = useState(true);
  const [current, setCurrent] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [showThumbs, setShowThumbs] = useState(!compact);
  const [showInfo, setShowInfo] = useState(false);
  const [sideTab, setSideTab] = useState<'pages' | 'outline'>('pages');
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
  const [measuring, setMeasuring] = useState(false);
  const [box, setBox] = useState({ w: 800, h: 600 });
  const [visiblePages, setVisiblePages] = useState<Set<number>>(new Set([1]));
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pageTexts, setPageTexts] = useState<string[] | null>(null);
  const [hitIndex, setHitIndex] = useState(0);
  const [meta, setMeta] = useState<{ title?: string; producer?: string; version?: string } | null>(
    null,
  );

  // Carregamento e liberação do documento (destroy ao fechar/bloquear sessão).
  useEffect(() => {
    let cancelled = false;
    const task = pdfjsLib.getDocument({ data: base64ToUint8Array(base64Data) });
    void task.promise
      .then(async (d) => {
        // Mostra o documento assim que a 1ª página é medida; as demais são medidas em lotes,
        // em segundo plano (autos com centenas de páginas abrem na hora).
        const first = await d.getPage(1);
        const firstVp = first.getViewport({ scale: 1, rotation: first.rotate });
        if (cancelled) return;
        const out: PageSize[] = Array.from({ length: d.numPages }, () => ({ w: firstVp.width, h: firstVp.height }));
        setSizes([...out]);
        setDoc(d);
        setMeasuring(d.numPages > 1);
        void d
          .getOutline()
          .then((o) => {
            if (!cancelled) setOutline(flattenOutline(o as RawOutlineNode[] | null));
          })
          .catch(() => undefined);
        const md = await d.getMetadata().catch(() => null);
        if (cancelled) return;
        const info = (md?.info ?? {}) as Record<string, unknown>;
        setMeta({
          title: typeof info['Title'] === 'string' ? (info['Title'] as string) : undefined,
          producer: typeof info['Producer'] === 'string' ? (info['Producer'] as string) : undefined,
          version:
            typeof info['PDFFormatVersion'] === 'string'
              ? (info['PDFFormatVersion'] as string)
              : undefined,
        });
        for (let i = 2; i <= d.numPages; i += 1) {
          const p = await d.getPage(i);
          if (cancelled) return;
          const vp = p.getViewport({ scale: 1, rotation: p.rotate });
          out[i - 1] = { w: vp.width, h: vp.height };
          if (i % SIZE_BATCH === 0 || i === d.numPages) setSizes([...out]);
        }
        if (!cancelled) setMeasuring(false);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Não foi possível abrir o PDF.');
      });
    return () => {
      cancelled = true;
      setDoc(null);
      // Libera worker, bitmaps e bytes descriptografados ao fechar o documento ou bloquear a sessão.
      void task.destroy();
    };
  }, [base64Data]);

  // Mede a área disponível (responsivo, DPI do Windows).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [doc]);

  const refSize = useMemo<PageSize>(() => {
    const s = sizes[current - 1] ?? sizes[0] ?? { w: 595, h: 842 };
    return rotation % 180 !== 0 ? { w: s.h, h: s.w } : s;
  }, [sizes, current, rotation]);
  const scale = computeFitScale(fit, refSize, box, customZoom);
  const zoomPct = Math.round((scale / CSS_PER_PT) * 100);

  // Observa quais páginas estão visíveis; renderiza visíveis ± 1 (pré-carregamento limitado).
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !doc || !continuous) return;
    const io = new IntersectionObserver(
      (entries) => {
        setVisiblePages((prev) => {
          const next = new Set(prev);
          for (const e of entries) {
            const n = Number((e.target as HTMLElement).dataset['page']);
            if (e.isIntersecting) next.add(n);
            else next.delete(n);
          }
          return next;
        });
        const top = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) {
          const n = Number((top.target as HTMLElement).dataset['page']);
          if (n) {
            setCurrent(n);
            setPageInput(String(n));
          }
        }
      },
      { root, rootMargin: '200px 0px', threshold: 0.01 },
    );
    root.querySelectorAll('.jf-pdf-page').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [doc, continuous, scale, rotation, sizes.length]);

  const renderSet = useMemo(() => {
    const s = new Set<number>();
    if (!continuous) {
      s.add(current);
      return s;
    }
    for (const n of visiblePages) {
      s.add(n);
      if (n > 1) s.add(n - 1);
      if (n < sizes.length) s.add(n + 1);
    }
    if (s.size === 0) s.add(current);
    return s;
  }, [continuous, visiblePages, current, sizes.length]);

  const goTo = useCallback(
    (n: number) => {
      const target = Math.max(1, Math.min(sizes.length || 1, n));
      setCurrent(target);
      setPageInput(String(target));
      if (continuous) {
        const el = scrollRef.current?.querySelector(`[data-page="${target}"]`);
        el?.scrollIntoView({ block: 'start' });
      } else {
        scrollRef.current?.scrollTo({ top: 0 });
      }
    },
    [continuous, sizes.length],
  );

  const zoomBy = (dir: 1 | -1) => {
    const cur = scale / CSS_PER_PT;
    const next =
      dir > 0
        ? (ZOOM_STEPS.find((z) => z > cur + 0.001) ?? ZOOM_MAX)
        : ([...ZOOM_STEPS].reverse().find((z) => z < cur - 0.001) ?? ZOOM_MIN);
    setCustomZoom(next);
    setFit('custom');
  };

  // Guarda o modo de ajuste/zoom preferido para os próximos documentos.
  useEffect(() => {
    try {
      window.localStorage.setItem(FIT_PREF_KEY, fit);
      window.localStorage.setItem(ZOOM_PREF_KEY, String(customZoom));
    } catch {
      // armazenamento local indisponível: a preferência apenas não é lembrada
    }
  }, [fit, customZoom]);

  // Ctrl + roda do mouse amplia/reduz (listener não passivo para impedir o zoom da janela).
  const zoomByRef = useRef(zoomBy);
  useEffect(() => {
    zoomByRef.current = zoomBy;
  });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || e.deltaY === 0) return;
      e.preventDefault();
      zoomByRef.current(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [doc]);

  const openOutlineEntry = async (entry: OutlineEntry) => {
    if (!doc) return;
    const page = await resolveOutlinePage(doc, entry.dest);
    if (page) goTo(page);
  };

  // Texto por página (para pesquisa), carregado sob demanda ao abrir a busca.
  useEffect(() => {
    if (!searchOpen || !doc || pageTexts) return;
    let cancelled = false;
    void (async () => {
      const out: string[] = [];
      for (let i = 1; i <= doc.numPages; i += 1) {
        const p = await doc.getPage(i);
        const tc = await p.getTextContent();
        out.push(tc.items.map((it) => ('str' in it ? it.str : '')).join(' '));
        if (cancelled) return;
      }
      setPageTexts(out);
    })();
    return () => {
      cancelled = true;
    };
  }, [searchOpen, doc, pageTexts]);

  const hasTextLayer = (pageTexts ?? []).some((t) => t.trim().length > 15);
  const hits = useMemo(() => {
    const q = normalizeSearch(query.trim());
    if (q.length < 2 || !pageTexts) return [] as number[];
    const pages: number[] = [];
    pageTexts.forEach((t, i) => {
      const nt = normalizeSearch(t);
      let idx = nt.indexOf(q);
      while (idx >= 0) {
        pages.push(i + 1);
        idx = nt.indexOf(q, idx + q.length);
      }
    });
    return pages;
  }, [query, pageTexts]);
  const ocrHits = useMemo(() => {
    const q = normalizeSearch(query.trim());
    if (q.length < 2 || !ocrText || hasTextLayer) return 0;
    return normalizeSearch(ocrText).split(q).length - 1;
  }, [query, ocrText, hasTextLayer]);

  const jumpHit = (delta: number) => {
    if (!hits.length) return;
    const next = (hitIndex + delta + hits.length) % hits.length;
    setHitIndex(next);
    goTo(hits[next]!);
  };

  const toggleFullscreen = () => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (e.ctrlKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setSearchOpen(true);
      setTimeout(() => searchRef.current?.focus(), 0);
      return;
    }
    if (e.ctrlKey && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      zoomBy(1);
      return;
    }
    if (e.ctrlKey && e.key === '-') {
      e.preventDefault();
      zoomBy(-1);
      return;
    }
    if (e.ctrlKey && e.key === '0') {
      e.preventDefault();
      setFit('page');
      return;
    }
    if (tag === 'INPUT') return;
    if (e.key === 'PageDown' || (!continuous && e.key === 'ArrowRight')) {
      e.preventDefault();
      goTo(current + 1);
    } else if (e.key === 'PageUp' || (!continuous && e.key === 'ArrowLeft')) {
      e.preventDefault();
      goTo(current - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      goTo(1);
    } else if (e.key === 'End') {
      e.preventDefault();
      goTo(sizes.length);
    }
  };

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-[#B91C1C]/40 bg-[#B91C1C]/5 p-4 text-xs"
      >
        Não foi possível abrir este PDF: {error}
      </div>
    );
  }

  const pagesToShow = continuous ? sizes.map((_, i) => i + 1) : [current];
  const activeHitPage = hits[hitIndex];
  const tb = 'jf-icon-btn';

  return (
    <div
      ref={rootRef}
      className={cn(
        'jf-pdf-viewer flex min-h-0 flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]',
        compact ? 'h-[460px]' : 'h-full min-h-[420px]',
      )}
      onKeyDown={onKeyDown}
      tabIndex={-1}
      data-testid="pdf-viewer"
    >
      {/* Barra superior compacta */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-2 py-1.5">
        <div className="jf-toolbar-group">
          <button
            type="button"
            className={tb}
            onClick={() => setShowThumbs((v) => !v)}
            aria-pressed={showThumbs}
            title="Miniaturas"
          >
            {showThumbs ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </button>
        </div>
        <div className="jf-toolbar-group">
          <button
            type="button"
            className={tb}
            onClick={() => goTo(current - 1)}
            disabled={current <= 1}
            title="Página anterior (PageUp)"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            aria-label="Ir para a página"
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value.replace(/\D/g, '').slice(0, 5))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') goTo(Number(pageInput) || 1);
            }}
            onBlur={() => setPageInput(String(current))}
            className="h-7 w-10 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center text-xs"
          />
          <span className="px-1 text-xs text-[var(--text-secondary)]" data-testid="pdf-page-count">
            / {sizes.length || '…'}
          </span>
          {measuring && (
            <span className="sr-only" role="status">
              Medindo páginas do documento
            </span>
          )}
          <button
            type="button"
            className={tb}
            onClick={() => goTo(current + 1)}
            disabled={current >= sizes.length}
            title="Próxima página (PageDown)"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="jf-toolbar-group">
          <button
            type="button"
            className={tb}
            onClick={() => zoomBy(-1)}
            disabled={zoomPct <= 25}
            title="Reduzir (Ctrl -)"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <select
            aria-label="Zoom"
            value={fit === 'custom' ? String(customZoom) : fit}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'width' || v === 'height' || v === 'page' || v === 'actual') setFit(v);
              else {
                setCustomZoom(Number(v));
                setFit('custom');
              }
            }}
            className="h-7 rounded border-0 bg-transparent px-1 text-xs"
          >
            <option value="width">Ajustar à largura</option>
            <option value="height">Ajustar à altura</option>
            <option value="page">Ajustar à página</option>
            <option value="actual">Tamanho real</option>
            {ZOOM_STEPS.map((z) => (
              <option key={z} value={String(z)}>
                {Math.round(z * 100)}%
              </option>
            ))}
            {fit === 'custom' && !ZOOM_STEPS.includes(customZoom) && (
              <option value={String(customZoom)}>{zoomPct}%</option>
            )}
          </select>
          <span
            className="w-10 text-center font-mono text-[11px] text-[var(--text-secondary)]"
            data-testid="pdf-zoom"
          >
            {zoomPct}%
          </span>
          <button
            type="button"
            className={tb}
            onClick={() => zoomBy(1)}
            disabled={zoomPct >= 400}
            title="Ampliar (Ctrl +)"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
        <div className="jf-toolbar-group">
          <button
            type="button"
            className={tb}
            onClick={() => setFit('width')}
            aria-pressed={fit === 'width'}
            title="Ajustar à largura"
          >
            <MoveHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={tb}
            onClick={() => setFit('height')}
            aria-pressed={fit === 'height'}
            title="Ajustar à altura"
          >
            <MoveVertical className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={tb}
            onClick={() => setFit('page')}
            aria-pressed={fit === 'page'}
            title="Ajustar à página (Ctrl 0)"
          >
            <Expand className="h-4 w-4" />
          </button>
        </div>
        <div className="jf-toolbar-group">
          <button
            type="button"
            className={tb}
            onClick={() => setContinuous(true)}
            aria-pressed={continuous}
            title="Rolagem contínua"
          >
            <Rows3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={tb}
            onClick={() => setContinuous(false)}
            aria-pressed={!continuous}
            title="Página por página"
          >
            <Columns2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={tb}
            onClick={() => setRotation((r) => (r + 90) % 360)}
            title="Girar visualização 90° (não altera o arquivo)"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <div className="jf-toolbar-group">
            <button
              type="button"
              className={tb}
              onClick={() => {
                setSearchOpen((v) => !v);
                setTimeout(() => searchRef.current?.focus(), 0);
              }}
              aria-pressed={searchOpen}
              title="Pesquisar no documento (Ctrl F)"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={tb}
              onClick={() => setShowInfo((v) => !v)}
              aria-pressed={showInfo}
              title="Propriedades"
            >
              <Info className="h-4 w-4" />
            </button>
            <button type="button" className={tb} onClick={toggleFullscreen} title="Tela cheia">
              <Maximize className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {searchOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 text-xs">
          <Search className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHitIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') jumpHit(e.shiftKey ? -1 : 1);
              if (e.key === 'Escape') setSearchOpen(false);
            }}
            placeholder="Pesquisar no documento…"
            aria-label="Pesquisar no documento"
            className="h-7 w-56 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2"
          />
          <span className="text-[var(--text-secondary)]" data-testid="pdf-search-count">
            {!pageTexts
              ? 'Indexando texto…'
              : hasTextLayer
                ? `${hits.length ? hitIndex + 1 : 0} de ${hits.length}`
                : ocrText
                  ? `Sem camada de texto — ${ocrHits} ocorrência(s) no texto do OCR (sem destaque na página)`
                  : 'PDF digitalizado sem camada de texto: pesquisa depende do OCR'}
          </span>
          <button
            type="button"
            className={tb}
            onClick={() => jumpHit(-1)}
            disabled={!hits.length}
            title="Anterior (Shift+Enter)"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={tb}
            onClick={() => jumpHit(1)}
            disabled={!hits.length}
            title="Próximo (Enter)"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={cn(tb, 'ml-auto')}
            onClick={() => setSearchOpen(false)}
            title="Fechar pesquisa"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {showThumbs && doc && (
          <aside
            className={cn(
              'flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40',
              sideTab === 'outline' && outline.length ? 'w-[232px]' : 'w-[132px]',
            )}
            aria-label={sideTab === 'outline' ? 'Sumário do documento' : 'Miniaturas'}
          >
            {outline.length > 0 && (
              <div className="flex border-b border-[var(--border-subtle)] text-[11px]" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === 'pages'}
                  className={cn('flex-1 px-2 py-1.5', sideTab === 'pages' ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]')}
                  onClick={() => setSideTab('pages')}
                >
                  Páginas
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === 'outline'}
                  data-testid="pdf-outline-tab"
                  className={cn('flex flex-1 items-center justify-center gap-1 px-2 py-1.5', sideTab === 'outline' ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]')}
                  onClick={() => setSideTab('outline')}
                >
                  <ListTree className="h-3 w-3" />
                  Sumário
                </button>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {sideTab === 'outline' && outline.length > 0 ? (
                <ul className="space-y-0.5 text-[11px]" data-testid="pdf-outline">
                  {outline.map((entry, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        className="w-full truncate rounded px-1.5 py-1 text-left text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                        style={{ paddingLeft: 6 + entry.depth * 10 }}
                        title={entry.title}
                        onClick={() => void openOutlineEntry(entry)}
                      >
                        {entry.title}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                sizes.map((s, i) => (
                  <Thumb
                    key={i}
                    doc={doc}
                    pageNumber={i + 1}
                    size={s}
                    rotation={rotation}
                    active={current === i + 1}
                    visible={Math.abs(current - (i + 1)) <= 12}
                    onClick={() => goTo(i + 1)}
                  />
                ))
              )}
            </div>
          </aside>
        )}

        <div
          ref={scrollRef}
          className="jf-pdf-scroll relative min-w-0 flex-1 overflow-auto bg-[#E7EAEF] dark:bg-[#0B1322]"
          data-testid="pdf-scroll"
        >
          {!doc ? (
            <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
              <FileText className="mr-2 h-4 w-4 animate-pulse" /> Carregando documento…
            </div>
          ) : (
            // Coluna em bloco: as páginas nunca são esticadas (sem flex stretch); centralização por margin auto.
            <div className="py-4" style={{ minWidth: 'max-content' }}>
              {pagesToShow.map((n) => (
                <div
                  key={n}
                  className="mx-auto px-6"
                  style={{ width: 'max-content', marginBottom: PAGE_GAP }}
                >
                  <PdfPage
                    doc={doc}
                    pageNumber={n}
                    size={sizes[n - 1]!}
                    scale={scale}
                    rotation={rotation}
                    shouldRender={renderSet.has(n)}
                    query={searchOpen ? query : ''}
                    activeHit={activeHitPage === n}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {showInfo && doc && (
          <aside
            className="w-60 shrink-0 space-y-2 overflow-y-auto border-l border-[var(--border-subtle)] p-3 text-[11px]"
            aria-label="Propriedades do PDF"
          >
            <div className="text-xs font-semibold">Propriedades</div>
            {fileName && (
              <div className="break-all">
                <span className="text-[var(--text-secondary)]">Arquivo:</span> {fileName}
              </div>
            )}
            {meta?.title && (
              <div>
                <span className="text-[var(--text-secondary)]">Título:</span> {meta.title}
              </div>
            )}
            {meta?.producer && (
              <div>
                <span className="text-[var(--text-secondary)]">Produtor:</span> {meta.producer}
              </div>
            )}
            {meta?.version && (
              <div>
                <span className="text-[var(--text-secondary)]">Versão PDF:</span> {meta.version}
              </div>
            )}
            <div>
              <span className="text-[var(--text-secondary)]">Páginas:</span> {sizes.length}
            </div>
            <div className="pt-1 text-[var(--text-secondary)]">Dimensões (mm):</div>
            <ul className="max-h-60 space-y-0.5 overflow-y-auto font-mono">
              {sizes.map((s, i) => (
                <li key={i}>
                  p.{i + 1}: {Math.round((s.w * 25.4) / 72)} × {Math.round((s.h * 25.4) / 72)}
                  {s.w > s.h ? ' (paisagem)' : ''}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </div>
  );
}

/** Pré-visualização universal (PDF, imagens, texto). Mantém a API usada pela Triagem. */
export function DocumentPreviewCanvas({
  extension,
  mimeType,
  base64Data,
  ocrText,
  fileName,
  compact = true,
}: {
  extension: string;
  mimeType: string;
  base64Data: string;
  ocrText: string;
  fileName?: string;
  compact?: boolean;
}) {
  const ext = extension.toLowerCase();
  const isPdf = ext === '.pdf';
  const isImage = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext);
  const isTxt = ext === '.txt';
  const [imgZoom, setImgZoom] = useState(1);
  const [imgRotation, setImgRotation] = useState(0);

  if (isPdf) {
    return (
      <PdfViewer
        key={base64Data.length + base64Data.slice(0, 64)}
        base64Data={base64Data}
        ocrText={ocrText}
        fileName={fileName}
        compact={compact}
      />
    );
  }

  if (isImage) {
    return (
      <div
        className={cn(
          'flex flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)]',
          compact ? 'h-[460px]' : 'h-full min-h-[420px]',
        )}
      >
        <div className="flex items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-2 py-1">
          <button
            type="button"
            className="jf-icon-btn"
            onClick={() => setImgZoom((z) => Math.max(0.25, z / 1.25))}
            title="Reduzir"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-12 text-center font-mono text-[11px]">
            {Math.round(imgZoom * 100)}%
          </span>
          <button
            type="button"
            className="jf-icon-btn"
            onClick={() => setImgZoom((z) => Math.min(4, z * 1.25))}
            title="Ampliar"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="jf-icon-btn"
            onClick={() => setImgZoom(1)}
            title="Ajustar"
          >
            <Expand className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="jf-icon-btn"
            onClick={() => setImgRotation((r) => (r + 90) % 360)}
            title="Girar visualização 90° (não altera o arquivo)"
            data-testid="image-rotate"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        </div>
        <div
          className="min-h-0 flex-1 overflow-auto bg-[#E7EAEF] p-4 dark:bg-[#0B1322]"
          onWheel={(e) => {
            if (!e.ctrlKey) return;
            setImgZoom((z) => (e.deltaY < 0 ? Math.min(4, z * 1.25) : Math.max(0.25, z / 1.25)));
          }}
        >
          <img
            src={`data:${mimeType};base64,${base64Data}`}
            alt="Pré-visualização do documento"
            className="mx-auto block rounded shadow-sm"
            data-rotation={imgRotation}
            style={{
              ...(imgZoom === 1
                ? { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' as const }
                : { width: `${imgZoom * 100}%`, maxWidth: 'none' }),
              transform: imgRotation ? `rotate(${imgRotation}deg)` : undefined,
              transition: 'transform 120ms ease-out',
            }}
          />
        </div>
      </div>
    );
  }

  let text = ocrText;
  if (isTxt && !text) {
    try {
      text = new TextDecoder('utf-8').decode(base64ToUint8Array(base64Data));
    } catch {
      text = '';
    }
  }
  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)]',
        compact ? 'max-h-[460px]' : 'h-full min-h-[420px]',
      )}
    >
      {!isTxt && (
        <div className="border-b border-[var(--border-subtle)] bg-[#B45309]/10 px-3 py-1.5 text-[11px]">
          Visualização simplificada (somente texto extraído) — não é reprodução fiel do leiaute
          original
          {ext ? ` (${ext.toUpperCase().slice(1)})` : ''}. Exporte o arquivo para abri-lo no
          aplicativo nativo.
        </div>
      )}
      <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-xs text-[var(--text-primary)]">
        {text || 'Pré-visualização de texto indisponível para este arquivo.'}
      </pre>
    </div>
  );
}

/**
 * Renderiza a 1ª página de um PDF como PNG (data URL) para miniaturas do Explorador.
 * Mantém a proporção real da página (viewport com /Rotate). O resultado fica apenas em memória
 * (cache do componente), nunca em disco; o documento pdf.js é destruído ao final.
 */
export async function renderPdfThumbnail(base64Data: string, targetWidth = 160): Promise<string> {
  const task = pdfjsLib.getDocument({ data: base64ToUint8Array(base64Data) });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(4, targetWidth / base.width);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    await page.render({ canvas, viewport }).promise;
    const url = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
    return url;
  } finally {
    void task.destroy();
  }
}
