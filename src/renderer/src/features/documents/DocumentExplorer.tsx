import {
  Suspense,
  createContext,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  File as FileIcon,
  FileImage,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  LayoutList,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  RotateCcw,
  Loader2,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Undo2,
  Upload,
  Users,
  Wrench,
  X,
  Building2,
  Layers,
} from 'lucide-react';
import { LOGICAL_SUBFOLDERS } from '@core/triage/documentTypes';
import type { ModuleId } from '@shared/navigation';
import type { DocumentItemDto } from '@shared/schemas/documents';
import type {
  ExplorerFolderDto,
  ExplorerFolderSuggestionDto,
  ExplorerTransferResultDto,
} from '@shared/schemas/explorer';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Dialog } from '../../components/ui/Dialog';
import { cn } from '../../lib/cn';
import { unwrapIpc } from '../../lib/ipc';
import { PdfToolsPanel } from './PdfToolsPanel';

const DocumentPreviewCanvas = lazy(() =>
  import('../../components/pdf/PdfViewer').then((m) => ({ default: m.DocumentPreviewCanvas })),
);

/* ------------------------------------------------------------------------------------------------
 * Tipos e utilidades
 * ---------------------------------------------------------------------------------------------- */

type ViewMode = 'list' | 'details' | 'gallery';
type SortKey = 'name' | 'size' | 'date' | 'type';
type FormatFilter = 'all' | 'pdf' | 'docx' | 'image' | 'txt' | 'other';

/**
 * Nó da árvore: 'all' | 'recent' | 'favorites' | 'office' | 'folders' | 'archived' | 'trash' | 'models'
 * | `client:<id>` | `client:<id>:<subfolder>` | `folder:<id>`.
 */
type NodeKey = string;

const PAGE_SIZE = 200;
const MAX_OPEN_TABS = 6;
const THUMB_CACHE_LIMIT = 80;
const THUMB_WIDTH = 180;
const DOC_DRAG_MIME = 'application/x-jurisflow-docs';
const FOLDER_DRAG_MIME = 'application/x-jurisflow-folder';
const PREFS_KEY = 'jurisflow.explorer.prefs.v1';

interface ExplorerPrefs {
  view: ViewMode;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  leftWidth: number;
  rightWidth: number;
  leftOpen: boolean;
  rightOpen: boolean;
}

const DEFAULT_PREFS: ExplorerPrefs = {
  view: 'details',
  sortKey: 'date',
  sortDir: 'desc',
  leftWidth: 248,
  rightWidth: 288,
  leftOpen: true,
  rightOpen: true,
};

/** Preferências de interface apenas (sem dados de cliente) — seguro em localStorage. */
function loadPrefs(): ExplorerPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<ExplorerPrefs>;
    return {
      view: parsed.view === 'list' || parsed.view === 'gallery' ? parsed.view : 'details',
      sortKey: (['name', 'size', 'date', 'type'] as const).includes(parsed.sortKey as SortKey)
        ? (parsed.sortKey as SortKey)
        : 'date',
      sortDir: parsed.sortDir === 'asc' ? 'asc' : 'desc',
      leftWidth: clamp(Number(parsed.leftWidth) || DEFAULT_PREFS.leftWidth, 180, 420),
      rightWidth: clamp(Number(parsed.rightWidth) || DEFAULT_PREFS.rightWidth, 240, 520),
      leftOpen: parsed.leftOpen !== false,
      rightOpen: parsed.rightOpen !== false,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function formatBytesPt(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / 1_000_000).toFixed(2).replace('.', ',')} MB`;
}

function formatDatePt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatOf(doc: DocumentItemDto): Exclude<FormatFilter, 'all'> {
  const ext = doc.extension.toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.docx' || ext === '.doc') return 'docx';
  if (['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff', '.bmp'].includes(ext)) return 'image';
  if (ext === '.txt') return 'txt';
  return 'other';
}

function subfolderName(code: string): string {
  return LOGICAL_SUBFOLDERS.find((s) => s.code === code)?.name ?? code;
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function DocTypeIcon({ doc, className }: { doc: DocumentItemDto; className?: string }) {
  const f = formatOf(doc);
  if (f === 'image') return <FileImage className={cn('text-[#0E7490]', className)} />;
  if (f === 'pdf') return <FileText className={cn('text-[#B91C1C]', className)} />;
  if (f === 'docx') return <FileText className={cn('text-[#1D4ED8]', className)} />;
  return <FileIcon className={cn('text-[var(--text-secondary)]', className)} />;
}

/* ------------------------------------------------------------------------------------------------
 * Miniaturas: cache somente em memória (limitado), fila com concorrência 2, liberado ao desmontar
 * (o bloqueio de sessão desmonta toda a área autenticada).
 * ---------------------------------------------------------------------------------------------- */

interface ThumbCache {
  get: (id: string) => string | undefined;
  request: (doc: DocumentItemDto) => Promise<string | null>;
}

const ThumbContext = createContext<ThumbCache | null>(null);

function useThumbCache(): ThumbCache {
  const cacheRef = useRef(new Map<string, string>());
  const pendingRef = useRef(new Map<string, Promise<string | null>>());
  const activeRef = useRef(0);
  const queueRef = useRef<Array<() => void>>([]);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    const cache = cacheRef.current;
    const pending = pendingRef.current;
    return () => {
      aliveRef.current = false;
      cache.clear();
      pending.clear();
      queueRef.current = [];
    };
  }, []);

  return useMemo<ThumbCache>(() => {
    const runLimited = <T,>(fn: () => Promise<T>): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const start = () => {
          activeRef.current += 1;
          fn()
            .then(resolve, reject)
            .finally(() => {
              activeRef.current -= 1;
              const next = queueRef.current.shift();
              if (next) next();
            });
        };
        if (activeRef.current < 2) start();
        else queueRef.current.push(start);
      });

    const remember = (id: string, url: string) => {
      const cache = cacheRef.current;
      cache.set(id, url);
      while (cache.size > THUMB_CACHE_LIMIT) {
        const oldest = cache.keys().next().value;
        if (oldest === undefined) break;
        cache.delete(oldest);
      }
    };

    return {
      get: (id) => cacheRef.current.get(id),
      request: (doc) => {
        const cached = cacheRef.current.get(doc.id);
        if (cached) return Promise.resolve(cached);
        const existing = pendingRef.current.get(doc.id);
        if (existing) return existing;
        const kind = formatOf(doc);
        const ext = doc.extension.toLowerCase();
        const supported = kind === 'pdf' || ['.png', '.jpg', '.jpeg', '.webp'].includes(ext);
        if (!supported) return Promise.resolve(null);
        const p = runLimited(async () => {
          if (!aliveRef.current) return null;
          // 1) Miniatura já persistida no banco cifrado (válida enquanto o SHA-256 do original não mudar).
          try {
            const stored = await unwrapIpc(window.jurisflow.explorer.getThumbnails([doc.id], THUMB_WIDTH));
            const hit = stored[doc.id];
            if (hit) {
              if (aliveRef.current) remember(doc.id, hit);
              return hit;
            }
          } catch {
            /* cache persistente indisponível: gera normalmente */
          }
          const preview = await unwrapIpc(window.jurisflow.documents.preview(doc.id));
          if (!aliveRef.current) return null;
          let url: string;
          if (kind === 'pdf') {
            const { renderPdfThumbnail } = await import('../../components/pdf/PdfViewer');
            url = await renderPdfThumbnail(preview.base64Data, THUMB_WIDTH);
          } else {
            url = await downscaleImage(
              `data:${preview.mimeType};base64,${preview.base64Data}`,
              THUMB_WIDTH,
            );
          }
          if (aliveRef.current) remember(doc.id, url);
          // 2) Persiste para as próximas aberturas (falha silenciosa: é apenas cache).
          if (url.length <= 400_000) {
            void window.jurisflow.explorer.saveThumbnail(doc.id, THUMB_WIDTH, url).catch(() => undefined);
          }
          return url;
        })
          .catch(() => null)
          .finally(() => pendingRef.current.delete(doc.id));
        pendingRef.current.set(doc.id, p);
        return p;
      },
    };
  }, []);
}

/** Trecho do conteúdo encontrado; termos vêm entre colchetes do FTS5 e são destacados. */
function ContentSnippet({ snippet }: { snippet: string }) {
  const parts = snippet.split(/([[^]]*])/g).filter(Boolean);
  return (
    <span
      className="block truncate text-[10.5px] leading-snug text-[var(--text-secondary)]"
      title={snippet.replace(/[[]]/g, '')}
      data-testid="explorer-content-snippet"
    >
      <span className="mr-1 font-semibold text-[#9A7B45] dark:text-[#D6B47A]">No conteúdo:</span>
      {parts.map((p, i) =>
        p.startsWith('[') && p.endsWith(']') ? (
          <mark key={i} className="rounded-sm bg-[#D6B47A]/35 px-0.5 text-[var(--text-primary)]">
            {p.slice(1, -1)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </span>
  );
}

function downscaleImage(src: string, width: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, width / Math.max(1, img.naturalWidth));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('canvas indisponível'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('imagem inválida'));
    img.src = src;
  });
}

function DocThumb({ doc, size = 'md' }: { doc: DocumentItemDto; size?: 'md' | 'lg' }) {
  const cache = useContext(ThumbContext);
  const ref = useRef<HTMLDivElement | null>(null);
  const [url, setUrl] = useState<string | null>(() => cache?.get(doc.id) ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!cache || url || failed) return;
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void cache.request(doc).then((u) => {
          if (cancelled) return;
          if (u) setUrl(u);
          else setFailed(true);
        });
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [cache, doc, url, failed]);

  return (
    <div
      ref={ref}
      className={cn(
        'flex items-center justify-center overflow-hidden rounded border border-[var(--border-subtle)] bg-white dark:bg-[#0B1220]',
        size === 'lg' ? 'h-56 w-full' : 'h-36 w-full',
      )}
    >
      {url ? (
        // object-contain: a miniatura nunca é esticada (mantém a proporção real da página).
        <img src={url} alt="" className="max-h-full max-w-full object-contain" draggable={false} />
      ) : (
        <DocTypeIcon doc={doc} className="h-8 w-8 opacity-60" />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Componente principal
 * ---------------------------------------------------------------------------------------------- */

type Toast = {
  tone: 'ok' | 'warn' | 'err';
  text: string;
  /** Exibe "Desfazer" (desfaz a ação mais recente do histórico). */
  canUndo?: boolean;
  openDir?: string;
};

/** Histórico de "Desfazer" do Explorador (1.5.0): várias ações, da mais recente para a mais antiga. */
type UndoEntry = { id: number; label: string; run: () => Promise<void> };
const UNDO_LIMIT = 20;
let undoCounter = 0;

/** Converte a operação inversa devolvida pelo serviço em uma ação executável. */
function transferUndoRunner(undo: NonNullable<ExplorerTransferResultDto['undo']>): () => Promise<void> {
  return async () => {
    if (undo.kind === 'move') {
      // O serviço já devolve a operação inversa: aplicar como está.
      await unwrapIpc(
        window.jurisflow.explorer.transferDocuments({
          fromFolderId: undo.fromFolderId,
          toFolderId: undo.toFolderId,
          documentIds: undo.documentIds,
          mode: 'move',
        }),
      );
    } else {
      // Desfazer uma adição = retirar da pasta.
      await unwrapIpc(window.jurisflow.explorer.removeDocuments(undo.folderId, undo.documentIds));
    }
  };
}
type CtxMenu = {
  x: number;
  y: number;
  target: { type: 'doc'; id: string } | { type: 'folder'; id: string };
};
type ConfirmState = {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  action: () => Promise<void>;
};
type PromptState = {
  title: string;
  label: string;
  initial: string;
  confirmLabel: string;
  action: (v: string) => Promise<void>;
};
type PickState = {
  title: string;
  description: string;
  allowRoot: boolean;
  excludeSubtreeOf?: string;
  action: (folderId: string | null) => Promise<void>;
};

interface TreeCtx {
  expanded: Set<string>;
  node: NodeKey;
  dropHover: string | null;
  setNode: (k: NodeKey) => void;
  toggleExpand: (k: string) => void;
  setCtxMenu: (m: CtxMenu) => void;
  folderDropProps: (f: ExplorerFolderDto) => Record<string, unknown>;
}
const TreeContext = createContext<TreeCtx | null>(null);

function TreeRow({
  k,
  label,
  icon,
  depth = 0,
  count,
  expandable,
  folder,
  testId,
}: {
  k: NodeKey;
  label: string;
  icon: ReactNode;
  depth?: number;
  count?: number;
  expandable?: boolean;
  folder?: ExplorerFolderDto;
  testId?: string;
}) {
  const t = useContext(TreeContext);
  if (!t) return null;
  const { expanded, node, dropHover, setNode, toggleExpand, setCtxMenu, folderDropProps } = t;
  const isOpen = expanded.has(k);
  const active = node === k;
  return (
    <div
      role="treeitem"
      aria-selected={active}
      aria-expanded={expandable ? isOpen : undefined}
      data-testid={testId}
      className={cn(
        'group flex h-7 cursor-pointer items-center gap-1 rounded-md pr-1 text-xs',
        active
          ? 'bg-[#D6B47A]/20 font-semibold text-[var(--text-primary)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]',
        folder && dropHover === folder.id && 'ring-2 ring-[#D6B47A]',
      )}
      style={{ paddingLeft: 4 + depth * 14 }}
      onClick={() => setNode(k)}
      onDoubleClick={() => expandable && toggleExpand(k)}
      onContextMenu={(e) => {
        if (!folder) return;
        e.preventDefault();
        setCtxMenu({ x: e.clientX, y: e.clientY, target: { type: 'folder', id: folder.id } });
      }}
      draggable={Boolean(folder && !folder.deletedAt)}
      onDragStart={(e) => {
        if (!folder) return;
        e.dataTransfer.setData(FOLDER_DRAG_MIME, folder.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      {...(folder ? folderDropProps(folder) : {})}
    >
      {expandable ? (
        <button
          type="button"
          aria-label={isOpen ? 'Recolher' : 'Expandir'}
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-[var(--bg-elevated)]"
          onClick={(e) => {
            e.stopPropagation();
            toggleExpand(k);
          }}
        >
          {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </button>
      ) : (
        <span className="w-5 shrink-0" />
      )}
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {folder?.isFavorite && <Star className="h-3 w-3 shrink-0 fill-[#D6B47A] text-[#D6B47A]" />}
      {typeof count === 'number' && (
        <span className="shrink-0 text-[10px] tabular-nums opacity-70">{count}</span>
      )}
    </div>
  );
}

export function DocumentExplorer({
  onRequestMerge,
  onNavigate,
}: {
  onRequestMerge: (docIds: string[]) => void;
  onNavigate?: (moduleId: ModuleId) => void;
}) {
  const queryClient = useQueryClient();
  const thumbCache = useThumbCache();
  const [prefs, setPrefs] = useState<ExplorerPrefs>(loadPrefs);
  const [node, setNodeRaw] = useState<NodeKey>('all');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['clients', 'folders']));
  const [search, setSearch] = useState('');
  const [contentSearch, setContentSearch] = useState(true);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(t);
  }, [search]);
  const contentQuery = useQuery({
    queryKey: ['explorer-content', debouncedSearch],
    queryFn: () => unwrapIpc(window.jurisflow.explorer.searchContent(debouncedSearch, 1000)),
    enabled: contentSearch && debouncedSearch.length >= 3,
    staleTime: 30_000,
  });
  const contentHits = useMemo(() => {
    const m = new Map<string, string>();
    if (!contentSearch || debouncedSearch.length < 3) return m;
    for (const h of contentQuery.data ?? []) m.set(h.documentId, h.snippet);
    return m;
  }, [contentQuery.data, contentSearch, debouncedSearch]);
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  /** Troca de nó: limpa seleção e paginação no próprio evento (sem efeito em cascata). */
  const setNode = useCallback((k: NodeKey) => {
    setNodeRaw(k);
    setSelected(new Set());
    setAnchorId(null);
    setVisibleCount(PAGE_SIZE);
    setSelectedFolderId(null);
  }, []);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<string>('explorer');
  const [toast, setToast] = useState<Toast | null>(null);
  const [ctxMenu, setCtxMenu] = useState<CtxMenu | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [promptState, setPromptState] = useState<PromptState | null>(null);
  const [pickState, setPickState] = useState<PickState | null>(null);
  const [dropHover, setDropHover] = useState<string | null>(null);
  const [externalDrag, setExternalDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const centerRef = useRef<HTMLDivElement | null>(null);
  const [centerWidth, setCenterWidth] = useState(1000);
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* preferências são opcionais */
    }
  }, [prefs]);

  const docsQuery = useQuery({
    queryKey: ['explorer-docs', 'active'],
    queryFn: () => unwrapIpc(window.jurisflow.documents.list({})),
  });
  const trashQuery = useQuery({
    queryKey: ['explorer-docs', 'trash'],
    enabled: node === 'trash',
    queryFn: () => unwrapIpc(window.jurisflow.documents.list({ includeTrashed: true })),
  });
  const stateQuery = useQuery({
    queryKey: ['explorer-state'],
    queryFn: () => unwrapIpc(window.jurisflow.explorer.getState()),
  });

  const docs = useMemo(() => docsQuery.data ?? [], [docsQuery.data]);
  const docsById = useMemo(() => {
    const m = new Map<string, DocumentItemDto>();
    for (const d of docs) m.set(d.id, d);
    for (const d of trashQuery.data ?? []) m.set(d.id, d);
    return m;
  }, [docs, trashQuery.data]);
  const folders = useMemo(() => stateQuery.data?.folders ?? [], [stateQuery.data]);
  const foldersById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const favoriteDocs = useMemo(
    () => new Set(stateQuery.data?.favoriteDocumentIds ?? []),
    [stateQuery.data],
  );
  const folderItems = useMemo(() => stateQuery.data?.items ?? {}, [stateQuery.data]);

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['explorer-docs'] }),
      queryClient.invalidateQueries({ queryKey: ['explorer-state'] }),
      queryClient.invalidateQueries({ queryKey: ['documents-list'] }),
    ]);
  }, [queryClient]);

  const runAction = useCallback(
    async (fn: () => Promise<void>) => {
      setBusy(true);
      try {
        await fn();
      } catch (err) {
        setToast({ tone: 'err', text: err instanceof Error ? err.message : 'Falha na operação.' });
      } finally {
        setBusy(false);
        await refresh();
      }
    },
    [refresh],
  );

  /* ---------------------------- histórico de desfazer (várias ações) --------------------------- */
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const pushUndo = useCallback((label: string, run: () => Promise<void>) => {
    undoCounter += 1;
    const entry: UndoEntry = { id: undoCounter, label, run };
    setUndoStack((prev) => [entry, ...prev].slice(0, UNDO_LIMIT));
  }, []);
  const undoLast = () => {
    const [top] = undoStack;
    if (!top || busy) return;
    setUndoStack((prev) => prev.filter((e) => e.id !== top.id));
    void runAction(async () => {
      await top.run();
      const left = undoStack.length - 1;
      setToast({
        tone: 'ok',
        text: `Desfeito: ${top.label}.${left > 0 ? ` Ainda é possível desfazer ${left} ação(ões).` : ''}`,
        canUndo: left > 0,
      });
    });
  };

  /* ---------------------------- clientes (com desambiguação de homônimos) ---------------------- */
  const clients = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const d of docs) {
      if (!d.clientId) continue;
      const cur = map.get(d.clientId) ?? {
        id: d.clientId,
        name: d.clientName ?? 'Cliente',
        count: 0,
      };
      cur.count += 1;
      map.set(d.clientId, cur);
    }
    const list = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    const nameCount = new Map<string, number>();
    for (const c of list) nameCount.set(c.name, (nameCount.get(c.name) ?? 0) + 1);
    return list.map((c) => ({
      ...c,
      label: (nameCount.get(c.name) ?? 0) > 1 ? `${c.name} · ${c.id.slice(0, 6)}` : c.name,
    }));
  }, [docs]);
  const clientLabel = useCallback(
    (id: string | null, fallback: string | null) =>
      clients.find((c) => c.id === id)?.label ?? fallback ?? 'Sem cliente',
    [clients],
  );

  /* ------------------------------------ pastas ---------------------------------------------- */
  const childrenOf = useCallback(
    (parentId: string | null, scope: 'live' | 'archived' | 'trash') =>
      folders
        .filter((f) => {
          if (scope === 'trash') {
            if (!f.deletedAt) return false;
            const parent = f.parentId ? foldersById.get(f.parentId) : undefined;
            return parentId === null ? !parent || !parent.deletedAt : f.parentId === parentId;
          }
          if (f.deletedAt) return false;
          if (scope === 'archived')
            return parentId === null ? Boolean(f.archivedAt) : f.parentId === parentId;
          return f.parentId === parentId && !f.archivedAt;
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [folders, foldersById],
  );

  const folderPath = useCallback(
    (id: string): ExplorerFolderDto[] => {
      const path: ExplorerFolderDto[] = [];
      let cur = foldersById.get(id);
      let guard = 0;
      while (cur && guard < 32) {
        path.unshift(cur);
        cur = cur.parentId ? foldersById.get(cur.parentId) : undefined;
        guard += 1;
      }
      return path;
    },
    [foldersById],
  );

  const isInSubtree = useCallback(
    (candidateId: string, rootId: string) => folderPath(candidateId).some((f) => f.id === rootId),
    [folderPath],
  );

  /* ------------------------------ conteúdo do nó atual ---------------------------------------- */
  const nodeInfo = useMemo(() => {
    let title = 'Todos os documentos';
    let nodeDocs: DocumentItemDto[] = [];
    let nodeFolders: ExplorerFolderDto[] = [];
    let crumbs: { key: NodeKey; label: string }[] = [];
    let currentFolder: ExplorerFolderDto | null = null;

    if (node === 'all') {
      nodeDocs = docs;
      crumbs = [{ key: 'all', label: 'Todos' }];
    } else if (node === 'recent') {
      title = 'Recentes';
      nodeDocs = [...docs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
      crumbs = [{ key: 'recent', label: 'Recentes' }];
    } else if (node === 'favorites') {
      title = 'Favoritos';
      nodeDocs = docs.filter((d) => favoriteDocs.has(d.id));
      nodeFolders = folders.filter((f) => f.isFavorite && !f.deletedAt);
      crumbs = [{ key: 'favorites', label: 'Favoritos' }];
    } else if (node === 'office') {
      title = 'Documentos do escritório';
      nodeDocs = docs.filter((d) => !d.clientId);
      crumbs = [{ key: 'office', label: 'Documentos do escritório' }];
    } else if (node === 'folders') {
      title = 'Pastas personalizadas';
      nodeFolders = childrenOf(null, 'live');
      crumbs = [{ key: 'folders', label: 'Pastas personalizadas' }];
    } else if (node === 'archived') {
      title = 'Pastas arquivadas';
      nodeFolders = childrenOf(null, 'archived');
      crumbs = [{ key: 'archived', label: 'Arquivadas' }];
    } else if (node === 'trash') {
      title = 'Lixeira';
      nodeDocs = trashQuery.data ?? [];
      nodeFolders = childrenOf(null, 'trash');
      crumbs = [{ key: 'trash', label: 'Lixeira' }];
    } else if (node.startsWith('client:')) {
      const [, clientId = '', sub] = node.split(':');
      const label = clientLabel(clientId, null);
      title = sub ? `${label} › ${subfolderName(sub)}` : label;
      nodeDocs = docs.filter((d) => d.clientId === clientId && (!sub || d.subfolderCode === sub));
      crumbs = [
        { key: 'clients', label: 'Clientes' },
        { key: `client:${clientId}`, label },
        ...(sub ? [{ key: node, label: subfolderName(sub) }] : []),
      ];
    } else if (node.startsWith('folder:')) {
      const id = node.slice('folder:'.length);
      currentFolder = foldersById.get(id) ?? null;
      if (currentFolder) {
        title = currentFolder.name;
        const scope = currentFolder.deletedAt
          ? 'trash'
          : currentFolder.archivedAt
            ? 'archived'
            : 'live';
        nodeFolders = folders
          .filter(
            (f) =>
              f.parentId === id &&
              (scope === 'trash' ? true : !f.deletedAt && (scope === 'archived' || !f.archivedAt)),
          )
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        nodeDocs = (folderItems[id] ?? [])
          .map((docId) => docsById.get(docId))
          .filter((d): d is DocumentItemDto => Boolean(d));
        crumbs = [
          {
            key: scope === 'trash' ? 'trash' : scope === 'archived' ? 'archived' : 'folders',
            label: scope === 'trash' ? 'Lixeira' : scope === 'archived' ? 'Arquivadas' : 'Pastas',
          },
          ...folderPath(id).map((f) => ({ key: `folder:${f.id}`, label: f.name })),
        ];
      }
    } else if (node === 'models') {
      title = 'Modelos e papéis timbrados';
      crumbs = [{ key: 'models', label: 'Modelos e papéis timbrados' }];
    }
    return { title, nodeDocs, nodeFolders, crumbs, currentFolder };
  }, [
    node,
    docs,
    favoriteDocs,
    folders,
    childrenOf,
    trashQuery.data,
    clientLabel,
    foldersById,
    folderItems,
    docsById,
    folderPath,
  ]);

  const filteredDocs = useMemo(() => {
    const q = normalize(search.trim());
    const list = nodeInfo.nodeDocs.filter((d) => {
      if (formatFilter !== 'all' && formatOf(d) !== formatFilter) return false;
      if (categoryFilter !== 'all' && d.subfolderCode !== categoryFilter) return false;
      if (!q) return true;
      return (
        normalize(
          `${d.standardizedName} ${d.originalFilename} ${d.clientName ?? ''} ${d.caseTitle ?? ''} ${d.caseCode ?? ''}`,
        ).includes(q) || contentHits.has(d.id)
      );
    });
    const dir = prefs.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (prefs.sortKey) {
        case 'name':
          return dir * a.standardizedName.localeCompare(b.standardizedName, 'pt-BR');
        case 'size':
          return dir * (a.byteSize - b.byteSize);
        case 'type':
          return (
            dir *
            (a.extension.localeCompare(b.extension) ||
              a.standardizedName.localeCompare(b.standardizedName, 'pt-BR'))
          );
        default:
          return dir * a.createdAt.localeCompare(b.createdAt);
      }
    });
    return list;
  }, [nodeInfo.nodeDocs, search, formatFilter, categoryFilter, prefs.sortKey, prefs.sortDir, contentHits]);

  const filteredFolders = useMemo(() => {
    const q = normalize(search.trim());
    return q
      ? nodeInfo.nodeFolders.filter((f) => normalize(f.name).includes(q))
      : nodeInfo.nodeFolders;
  }, [nodeInfo.nodeFolders, search]);

  const visibleDocs = filteredDocs.slice(0, visibleCount);

  const focusDoc = focusId ? (docsById.get(focusId) ?? null) : null;
  const isTrashView = node === 'trash' || Boolean(nodeInfo.currentFolder?.deletedAt);
  const inCustomFolder =
    node.startsWith('folder:') && nodeInfo.currentFolder && !nodeInfo.currentFolder.deletedAt;

  // Colunas adaptativas: em telas/escala menores (ex.: 1366×768 a 125%) a tabela não é cortada.
  useEffect(() => {
    const el = centerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setCenterWidth(Math.round(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeTab]);
  const density: 'wide' | 'medium' | 'narrow' =
    centerWidth >= 720 ? 'wide' : centerWidth >= 500 ? 'medium' : 'narrow';
  const detailColumns =
    density === 'wide'
      ? 'minmax(200px,3fr) minmax(110px,1.4fr) 56px 44px 76px 118px'
      : density === 'medium'
        ? 'minmax(160px,3fr) minmax(100px,1.5fr) 72px 92px'
        : 'minmax(120px,1fr) 72px';

  /* --------------------------------- seleção ------------------------------------------------- */
  const handleDocClick = (e: ReactMouseEvent, doc: DocumentItemDto) => {
    setSelectedFolderId(null);
    setFocusId(doc.id);
    if (e.shiftKey && anchorId) {
      const ids = visibleDocs.map((d) => d.id);
      const a = ids.indexOf(anchorId);
      const b = ids.indexOf(doc.id);
      if (a >= 0 && b >= 0) {
        const [s, t] = a < b ? [a, b] : [b, a];
        setSelected(new Set(ids.slice(s, t + 1)));
        return;
      }
    }
    if (e.ctrlKey || e.metaKey) {
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(doc.id)) next.delete(doc.id);
        else next.add(doc.id);
        return next;
      });
    } else {
      setSelected(new Set([doc.id]));
    }
    setAnchorId(doc.id);
  };

  const selectedIds = useMemo(
    () => Array.from(selected).filter((id) => docsById.has(id)),
    [selected, docsById],
  );

  /** Caixa de seleção: marca/desmarca sem precisar de Ctrl (Shift marca o intervalo). */
  const toggleDocCheckbox = (doc: DocumentItemDto, shiftKey: boolean) => {
    setSelectedFolderId(null);
    setFocusId(doc.id);
    if (shiftKey && anchorId) {
      const ids = visibleDocs.map((d) => d.id);
      const a = ids.indexOf(anchorId);
      const b = ids.indexOf(doc.id);
      if (a >= 0 && b >= 0) {
        const [s0, s1] = a < b ? [a, b] : [b, a];
        setSelected((prev) => new Set([...prev, ...ids.slice(s0, s1 + 1)]));
        return;
      }
    }
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(doc.id)) next.delete(doc.id);
      else next.add(doc.id);
      return next;
    });
    setAnchorId(doc.id);
  };
  const allVisibleSelected = visibleDocs.length > 0 && visibleDocs.every((d) => selected.has(d.id));
  const someVisibleSelected = !allVisibleSelected && visibleDocs.some((d) => selected.has(d.id));
  const toggleSelectAllVisible = () => {
    setSelectedFolderId(null);
    setSelected(allVisibleSelected ? new Set() : new Set(visibleDocs.map((d) => d.id)));
  };

  /* --------------------------------- abas do visualizador ------------------------------------ */
  const openDoc = (id: string) => {
    setOpenTabs((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      return next.length > MAX_OPEN_TABS ? next.slice(next.length - MAX_OPEN_TABS) : next;
    });
    setActiveTab(id);
  };
  const closeTab = (id: string) => {
    setOpenTabs((prev) => prev.filter((t) => t !== id));
    setActiveTab((cur) => (cur === id ? 'explorer' : cur));
  };

  /* --------------------------------- ações de documento -------------------------------------- */
  const trashDocs = (ids: string[]) => {
    if (ids.length === 0) return;
    setConfirmState({
      title:
        ids.length === 1
          ? 'Mover documento para a Lixeira?'
          : `Mover ${ids.length} documentos para a Lixeira?`,
      body: 'Os documentos podem ser restaurados pela Lixeira. Nenhum arquivo do cofre é apagado nesta etapa.',
      confirmLabel: 'Mover para a Lixeira',
      danger: true,
      action: async () => {
        for (const id of ids) await unwrapIpc(window.jurisflow.documents.trash(id));
        setSelected(new Set());
        setOpenTabs((prev) => prev.filter((t) => !ids.includes(t)));
        setActiveTab('explorer');
        const trashed = [...ids];
        pushUndo(`mover ${trashed.length} documento(s) para a Lixeira`, async () => {
          for (const id of trashed) await unwrapIpc(window.jurisflow.documents.restore(id));
        });
        setToast({
          tone: 'ok',
          text: `${ids.length} documento(s) movido(s) para a Lixeira.`,
          canUndo: true,
        });
      },
    });
  };

  const restoreDocs = (ids: string[]) =>
    void runAction(async () => {
      for (const id of ids) await unwrapIpc(window.jurisflow.documents.restore(id));
      setSelected(new Set());
      setToast({ tone: 'ok', text: `${ids.length} documento(s) restaurado(s).` });
    });

  const renameDoc = (doc: DocumentItemDto) =>
    setPromptState({
      title: 'Renomear documento',
      label: 'Novo nome padronizado',
      initial: doc.standardizedName,
      confirmLabel: 'Renomear',
      action: async (v) => {
        await unwrapIpc(window.jurisflow.documents.rename(doc.id, v));
        setToast({
          tone: 'ok',
          text: 'Documento renomeado. O arquivo original permanece inalterado no cofre.',
        });
      },
    });

  const toggleDocFavorite = (ids: string[]) =>
    void runAction(async () => {
      for (const id of ids) await unwrapIpc(window.jurisflow.explorer.toggleDocumentFavorite(id));
    });

  const exportDocs = (ids: string[]) => {
    if (ids.length === 0) return;
    setConfirmState({
      title: 'Exportar cópia para uma pasta do Windows?',
      body: (
        <>
          <p>
            {ids.length} documento(s) serão descriptografados e gravados na pasta escolhida.{' '}
            <strong>A cópia exportada deixa de estar protegida pelo cofre do JurisFlow.</strong>
          </p>
          <p className="mt-2 text-[var(--text-secondary)]">
            Arquivos existentes nunca são sobrescritos: um nome alternativo é usado.
          </p>
        </>
      ),
      confirmLabel: 'Escolher pasta e exportar',
      action: async () => {
        const dir = await unwrapIpc(window.jurisflow.system.selectDirectory());
        if (!dir) return;
        for (const id of ids) await unwrapIpc(window.jurisflow.explorer.exportDocument(id, dir));
        setToast({ tone: 'ok', text: `${ids.length} documento(s) exportado(s).`, openDir: dir });
      },
    });
  };

  const transferDocs = (ids: string[], mode: 'copy' | 'move', fromFolderId: string | null) => {
    if (ids.length === 0) return;
    setPickState({
      title: mode === 'move' ? 'Mover para pasta' : 'Adicionar à pasta',
      description:
        mode === 'move'
          ? 'O documento sai da pasta atual e passa a constar na pasta escolhida. O cliente e o processo vinculados não mudam.'
          : 'O documento passa a constar também na pasta escolhida (sem cópia física: o arquivo continua único no cofre).',
      allowRoot: false,
      action: async (toFolderId) => {
        if (!toFolderId) return;
        const res = await unwrapIpc(
          window.jurisflow.explorer.transferDocuments({
            fromFolderId: mode === 'move' ? fromFolderId : null,
            toFolderId,
            documentIds: ids,
            mode,
          }),
        );
        const label = `${mode === 'move' ? 'mover' : 'adicionar'} ${res.affected} documento(s) para "${foldersById.get(toFolderId)?.name ?? 'pasta'}"`;
        if (res.undo) pushUndo(label, transferUndoRunner(res.undo));
        setToast({
          tone: 'ok',
          text: `${res.affected} documento(s) ${mode === 'move' ? 'movido(s)' : 'adicionado(s)'} para "${foldersById.get(toFolderId)?.name ?? 'pasta'}".`,
          canUndo: Boolean(res.undo),
        });
      },
    });
  };

  const dropDocsOnFolder = (ids: string[], toFolderId: string, copy: boolean) => {
    const fromFolderId =
      inCustomFolder && nodeInfo.currentFolder ? nodeInfo.currentFolder.id : null;
    if (fromFolderId === toFolderId) return;
    const mode: 'copy' | 'move' = fromFolderId && !copy ? 'move' : 'copy';
    void runAction(async () => {
      const res = await unwrapIpc(
        window.jurisflow.explorer.transferDocuments({
          fromFolderId: mode === 'move' ? fromFolderId : null,
          toFolderId,
          documentIds: ids,
          mode,
        }),
      );
      const label = `${mode === 'move' ? 'mover' : 'adicionar'} ${res.affected} documento(s) para "${foldersById.get(toFolderId)?.name ?? 'pasta'}"`;
      if (res.undo) pushUndo(label, transferUndoRunner(res.undo));
      setToast({
        tone: 'ok',
        text: `${res.affected} documento(s) ${mode === 'move' ? 'movido(s)' : 'adicionado(s)'} para "${foldersById.get(toFolderId)?.name ?? 'pasta'}".`,
        canUndo: Boolean(res.undo),
      });
    });
  };

  const removeFromFolder = (ids: string[]) => {
    const folder = nodeInfo.currentFolder;
    if (!folder || ids.length === 0) return;
    void runAction(async () => {
      const affected = await unwrapIpc(window.jurisflow.explorer.removeDocuments(folder.id, ids));
      setSelected(new Set());
      pushUndo(`retirar ${affected} documento(s) de "${folder.name}"`, async () => {
        await unwrapIpc(
          window.jurisflow.explorer.transferDocuments({
            fromFolderId: null,
            toFolderId: folder.id,
            documentIds: ids,
            mode: 'copy',
          }),
        );
      });
      setToast({
        tone: 'ok',
        text: `${affected} documento(s) retirado(s) de "${folder.name}". Os documentos continuam no cofre.`,
        canUndo: true,
      });
    });
  };

  /* ------------------------------------ ações de pasta --------------------------------------- */
  const createFolder = (parentId: string | null, clientId: string | null) =>
    setPromptState({
      title: parentId ? 'Nova subpasta' : 'Nova pasta',
      label: 'Nome da pasta',
      initial: '',
      confirmLabel: 'Criar pasta',
      action: async (name) => {
        const created = await unwrapIpc(
          window.jurisflow.explorer.createFolder({ name, parentId, clientId }),
        );
        setExpanded((prev) => new Set(prev).add('folders').add(parentId ?? 'folders'));
        setToast({ tone: 'ok', text: `Pasta "${created.name}" criada.` });
      },
    });

  const renameFolder = (f: ExplorerFolderDto) =>
    setPromptState({
      title: 'Renomear pasta',
      label: 'Novo nome',
      initial: f.name,
      confirmLabel: 'Renomear',
      action: async (name) => {
        await unwrapIpc(window.jurisflow.explorer.renameFolder(f.id, name));
        if (name.trim() !== f.name) {
          pushUndo(`renomear "${f.name}" para "${name.trim()}"`, async () => {
            await unwrapIpc(window.jurisflow.explorer.renameFolder(f.id, f.name));
          });
          setToast({ tone: 'ok', text: `Pasta renomeada para "${name.trim()}".`, canUndo: true });
        }
      },
    });

  const moveFolder = (f: ExplorerFolderDto) =>
    setPickState({
      title: `Mover pasta "${f.name}"`,
      description:
        'Escolha a nova pasta-mãe. Pastas vinculadas a um cliente só podem ficar sob pastas do mesmo cliente ou sem cliente.',
      allowRoot: true,
      excludeSubtreeOf: f.id,
      action: async (parentId) => {
        await unwrapIpc(window.jurisflow.explorer.moveFolder(f.id, parentId));
        const previousParent = f.parentId;
        pushUndo(`mover a pasta "${f.name}"`, async () => {
          await unwrapIpc(window.jurisflow.explorer.moveFolder(f.id, previousParent));
        });
        setToast({ tone: 'ok', text: 'Pasta movida.', canUndo: true });
      },
    });

  const folderAction = (
    f: ExplorerFolderDto,
    kind: 'duplicate' | 'archive' | 'unarchive' | 'favorite' | 'restore',
  ) =>
    void runAction(async () => {
      if (kind === 'duplicate') {
        const copy = await unwrapIpc(window.jurisflow.explorer.duplicateFolder(f.id));
        setToast({
          tone: 'ok',
          text: `Estrutura duplicada como "${copy.name}" (somente pastas, sem documentos).`,
        });
      } else if (kind === 'archive' || kind === 'unarchive') {
        await unwrapIpc(window.jurisflow.explorer.setFolderArchived(f.id, kind === 'archive'));
        pushUndo(`${kind === 'archive' ? 'arquivar' : 'desarquivar'} "${f.name}"`, async () => {
          await unwrapIpc(window.jurisflow.explorer.setFolderArchived(f.id, kind !== 'archive'));
        });
        setToast({
          tone: 'ok',
          text: kind === 'archive' ? 'Pasta arquivada.' : 'Pasta desarquivada.',
          canUndo: true,
        });
      } else if (kind === 'favorite') {
        await unwrapIpc(window.jurisflow.explorer.toggleFolderFavorite(f.id));
        pushUndo(`favoritar/desfavoritar "${f.name}"`, async () => {
          await unwrapIpc(window.jurisflow.explorer.toggleFolderFavorite(f.id));
        });
      } else {
        await unwrapIpc(window.jurisflow.explorer.restoreFolder(f.id));
        setToast({ tone: 'ok', text: 'Pasta restaurada.' });
      }
    });

  const trashFolder = (f: ExplorerFolderDto) =>
    setConfirmState({
      title: `Excluir a pasta "${f.name}"?`,
      body: 'A pasta e suas subpastas vão para a Lixeira. Os documentos NÃO são excluídos: continuam no cofre e nas demais pastas.',
      confirmLabel: 'Mover para a Lixeira',
      danger: true,
      action: async () => {
        const n = await unwrapIpc(window.jurisflow.explorer.trashFolder(f.id));
        if (node === `folder:${f.id}`) setNode('folders');
        pushUndo(`excluir a pasta "${f.name}"`, async () => {
          await unwrapIpc(window.jurisflow.explorer.restoreFolder(f.id));
        });
        setToast({ tone: 'ok', text: `${n} pasta(s) movida(s) para a Lixeira.`, canUndo: true });
      },
    });

  const purgeFolder = (f: ExplorerFolderDto) =>
    setConfirmState({
      title: `Excluir definitivamente "${f.name}"?`,
      body: 'A organização desta pasta (e subpastas) será apagada definitivamente. Os documentos permanecem no cofre. Esta ação não pode ser desfeita.',
      confirmLabel: 'Excluir definitivamente',
      danger: true,
      action: async () => {
        await unwrapIpc(window.jurisflow.explorer.purgeFolder(f.id));
        if (node === `folder:${f.id}`) setNode('trash');
        setToast({ tone: 'ok', text: 'Pasta excluída definitivamente.' });
      },
    });

  const exportFolder = (f: ExplorerFolderDto) =>
    setConfirmState({
      title: `Exportar a pasta "${f.name}"?`,
      body: (
        <p>
          A estrutura de pastas e os documentos serão gravados na pasta do Windows escolhida.{' '}
          <strong>A cópia exportada deixa de estar protegida pelo cofre.</strong> Nada é
          sobrescrito.
        </p>
      ),
      confirmLabel: 'Escolher pasta e exportar',
      action: async () => {
        const dir = await unwrapIpc(window.jurisflow.system.selectDirectory());
        if (!dir) return;
        const res = await unwrapIpc(window.jurisflow.explorer.exportFolder(f.id, dir));
        setToast({
          tone: 'ok',
          text: `${res.exportedCount} documento(s) exportado(s) em ${res.rootPath}`,
          openDir: res.rootPath,
        });
      },
    });

  /* --------------------------------- importação ---------------------------------------------- */
  const reportImport = (res: {
    totalFiles: number;
    pendingReviewFiles: number;
    failedFiles: number;
    failures: Array<{ filename: string }>;
  }) =>
    setToast({
      tone: res.failedFiles > 0 ? 'warn' : 'ok',
      text:
        `${res.totalFiles} arquivo(s) enviados à Triagem: ${res.pendingReviewFiles} aguardando revisão humana` +
        (res.failedFiles > 0
          ? `, ${res.failedFiles} com falha (${res.failures
              .map((f) => f.filename)
              .slice(0, 3)
              .join(', ')})`
          : '') +
        '. Nada entra no repositório sem aprovação.',
    });

  const importPaths = (paths: string[], sourceType: 'drag_drop' | 'folder_import') =>
    void runAction(async () => {
      if (paths.length === 0) return;
      reportImport(await unwrapIpc(window.jurisflow.triage.importPaths({ paths, sourceType })));
      await queryClient.invalidateQueries({ queryKey: ['triage-queue'] });
    });

  const importFolder = () =>
    void runAction(async () => {
      const dir = await unwrapIpc(window.jurisflow.system.selectDirectory());
      if (!dir) return;
      // Recursiva, sem seguir links simbólicos/junções (limites de profundidade e quantidade no Main).
      reportImport(
        await unwrapIpc(
          window.jurisflow.triage.importPaths({ paths: [dir], sourceType: 'folder_import' }),
        ),
      );
      await queryClient.invalidateQueries({ queryKey: ['triage-queue'] });
    });

  const importFiles = () =>
    void runAction(async () => {
      const files = await unwrapIpc(window.jurisflow.system.selectImportFiles());
      if (files.length === 0) return;
      reportImport(
        await unwrapIpc(
          window.jurisflow.triage.importPaths({ paths: files, sourceType: 'drag_drop' }),
        ),
      );
      await queryClient.invalidateQueries({ queryKey: ['triage-queue'] });
    });

  /* --------------------------------- teclado ------------------------------------------------- */
  const onCenterKeyDown = (e: ReactKeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setSelected(new Set(visibleDocs.map((d) => d.id)));
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undoLast();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      searchRef.current?.focus();
    } else if (e.key === 'Delete') {
      e.preventDefault();
      if (selectedIds.length > 0 && !isTrashView) trashDocs(selectedIds);
      else if (selectedFolderId) {
        const f = foldersById.get(selectedFolderId);
        if (f && !f.deletedAt) trashFolder(f);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedFolderId) setNode(`folder:${selectedFolderId}`);
      else if (focusId && docsById.has(focusId)) openDoc(focusId);
    } else if (e.key === 'F2') {
      e.preventDefault();
      if (selectedFolderId) {
        const f = foldersById.get(selectedFolderId);
        if (f) renameFolder(f);
      } else if (focusDoc && !isTrashView) renameDoc(focusDoc);
    } else if (e.key === 'Escape') {
      setSelected(new Set());
      setSelectedFolderId(null);
      setCtxMenu(null);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const ids = visibleDocs.map((d) => d.id);
      if (ids.length === 0) return;
      const cur = focusId ? ids.indexOf(focusId) : -1;
      const nextIdx = clamp(cur + (e.key === 'ArrowDown' ? 1 : -1), 0, ids.length - 1);
      const nextId = ids[nextIdx];
      if (!nextId) return;
      setFocusId(nextId);
      setAnchorId(nextId);
      setSelected(e.shiftKey ? (prev) => new Set(prev).add(nextId) : new Set([nextId]));
      centerRef.current
        ?.querySelector<HTMLElement>(`[data-doc-id="${nextId}"]`)
        ?.scrollIntoView({ block: 'nearest' });
    }
  };

  // Fecha menu de contexto em clique externo / Esc.
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', close);
    };
  }, [ctxMenu]);

  useEffect(() => {
    if (!toast || toast.tone === 'err' || toast.openDir) return;
    const t = window.setTimeout(() => setToast(null), toast.canUndo ? 12000 : 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  /* --------------------------------- redimensionamento --------------------------------------- */
  const startResize = (side: 'left' | 'right') => (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = side === 'left' ? prefs.leftWidth : prefs.rightWidth;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      setPrefs((p) =>
        side === 'left'
          ? { ...p, leftWidth: clamp(startW + dx, 180, 420) }
          : { ...p, rightWidth: clamp(startW - dx, 240, 520) },
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  /* --------------------------------- drag & drop --------------------------------------------- */
  const onDocDragStart = (e: ReactDragEvent, doc: DocumentItemDto) => {
    const ids = selected.has(doc.id) ? selectedIds : [doc.id];
    e.dataTransfer.setData(DOC_DRAG_MIME, JSON.stringify(ids));
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  const folderDropProps = (folder: ExplorerFolderDto) => ({
    onDragOver: (e: ReactDragEvent) => {
      if (folder.deletedAt) return;
      const types = Array.from(e.dataTransfer.types);
      if (types.includes(DOC_DRAG_MIME) || types.includes(FOLDER_DRAG_MIME)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = e.ctrlKey || !inCustomFolder ? 'copy' : 'move';
        setDropHover(folder.id);
      }
    },
    onDragLeave: () => setDropHover((cur) => (cur === folder.id ? null : cur)),
    onDrop: (e: ReactDragEvent) => {
      setDropHover(null);
      if (folder.deletedAt) return;
      const docData = e.dataTransfer.getData(DOC_DRAG_MIME);
      const folderData = e.dataTransfer.getData(FOLDER_DRAG_MIME);
      if (docData) {
        e.preventDefault();
        e.stopPropagation();
        try {
          const ids = (JSON.parse(docData) as unknown[]).filter(
            (v): v is string => typeof v === 'string',
          );
          if (ids.length > 0) dropDocsOnFolder(ids, folder.id, e.ctrlKey);
        } catch {
          /* payload inválido: ignora */
        }
      } else if (folderData && folderData !== folder.id) {
        e.preventDefault();
        e.stopPropagation();
        if (isInSubtree(folder.id, folderData)) {
          setToast({ tone: 'err', text: 'Não é possível mover uma pasta para dentro dela mesma.' });
          return;
        }
        void runAction(async () => {
          await unwrapIpc(window.jurisflow.explorer.moveFolder(folderData, folder.id));
          setToast({ tone: 'ok', text: 'Pasta movida.' });
        });
      }
    },
  });

  const onCenterDragOver = (e: ReactDragEvent) => {
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setExternalDrag(true);
    }
  };
  const onCenterDrop = (e: ReactDragEvent) => {
    setExternalDrag(false);
    if (e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    const paths = window.jurisflow.system.getFilePaths(e.dataTransfer.files);
    importPaths(paths, 'drag_drop');
  };

  /* --------------------------------- render: árvore ------------------------------------------ */
  const toggleExpand = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const renderFolderBranch = (
    parentId: string | null,
    depth: number,
    scope: 'live' | 'archived',
  ): ReactNode =>
    childrenOf(parentId, scope).map((f) => {
      const k = `folder:${f.id}`;
      const kids = folders.filter(
        (c) => c.parentId === f.id && !c.deletedAt && (scope === 'archived' || !c.archivedAt),
      );
      return (
        <div key={f.id} role="group">
          <TreeRow
            k={k}
            label={f.clientId ? `${f.name}` : f.name}
            icon={
              expanded.has(k) ? (
                <FolderOpen className="h-3.5 w-3.5 text-[#D6B47A]" />
              ) : (
                <Folder className="h-3.5 w-3.5 text-[#D6B47A]" />
              )
            }
            depth={depth}
            count={f.itemCount}
            expandable={kids.length > 0}
            folder={f}
            testId={`tree-folder-${f.name}`}
          />
          {expanded.has(k) && renderFolderBranch(f.id, depth + 1, scope)}
        </div>
      );
    });

  const treeCtx: TreeCtx = {
    expanded,
    node,
    dropHover,
    setNode,
    toggleExpand,
    setCtxMenu,
    folderDropProps,
  };

  const tree = (
    <TreeContext.Provider value={treeCtx}>
      <nav aria-label="Árvore de pastas" role="tree" className="space-y-0.5 p-1.5">
        <TreeRow
          k="all"
          label="Todos"
          icon={<Layers className="h-3.5 w-3.5" />}
          count={docs.length}
          testId="tree-all"
        />
        <TreeRow k="recent" label="Recentes" icon={<Clock className="h-3.5 w-3.5" />} />
        <TreeRow
          k="favorites"
          label="Favoritos"
          icon={<Star className="h-3.5 w-3.5" />}
          count={favoriteDocs.size}
        />
        <div className="my-1.5 border-t border-[var(--border-subtle)]" />
        <TreeRow
          k="clients"
          label="Clientes"
          icon={<Users className="h-3.5 w-3.5" />}
          expandable
          count={clients.length}
        />
        {expanded.has('clients') &&
          clients.map((c) => {
            const k = `client:${c.id}`;
            const subs = LOGICAL_SUBFOLDERS.filter((s) =>
              docs.some((d) => d.clientId === c.id && d.subfolderCode === s.code),
            );
            return (
              <div key={c.id} role="group">
                <TreeRow
                  k={k}
                  label={c.label}
                  icon={<Users className="h-3.5 w-3.5 opacity-70" />}
                  depth={1}
                  count={c.count}
                  expandable={subs.length > 0}
                />
                {expanded.has(k) &&
                  subs.map((s) => (
                    <TreeRow
                      key={s.code}
                      k={`${k}:${s.code}`}
                      label={s.folderName}
                      icon={<Folder className="h-3.5 w-3.5 opacity-70" />}
                      depth={2}
                      count={
                        docs.filter((d) => d.clientId === c.id && d.subfolderCode === s.code).length
                      }
                    />
                  ))}
              </div>
            );
          })}
        <TreeRow
          k="folders"
          label="Pastas personalizadas"
          icon={<FolderInput className="h-3.5 w-3.5" />}
          expandable
          testId="tree-custom-folders"
        />
        {expanded.has('folders') && renderFolderBranch(null, 1, 'live')}
        <TreeRow k="archived" label="Arquivadas" icon={<Archive className="h-3.5 w-3.5" />} />
        <div className="my-1.5 border-t border-[var(--border-subtle)]" />
        <TreeRow
          k="office"
          label="Documentos do escritório"
          icon={<Building2 className="h-3.5 w-3.5" />}
          count={docs.filter((d) => !d.clientId).length}
        />
        <TreeRow
          k="models"
          label="Modelos e papéis timbrados"
          icon={<FileText className="h-3.5 w-3.5" />}
        />
        <TreeRow
          k="trash"
          label="Lixeira"
          icon={<Trash2 className="h-3.5 w-3.5" />}
          testId="tree-trash"
        />
      </nav>
    </TreeContext.Provider>
  );

  /* --------------------------------- render: centro ------------------------------------------ */
  const folderTile = (f: ExplorerFolderDto) => (
    <div
      key={f.id}
      role="row"
      tabIndex={-1}
      data-testid={`folder-row-${f.name}`}
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-[var(--bg-elevated)]',
        selectedFolderId === f.id && 'bg-[#D6B47A]/15 ring-1 ring-[#D6B47A]/60',
        dropHover === f.id && 'ring-2 ring-[#D6B47A]',
      )}
      onClick={() => {
        setSelectedFolderId(f.id);
        setSelected(new Set());
      }}
      onDoubleClick={() => setNode(`folder:${f.id}`)}
      onContextMenu={(e) => {
        e.preventDefault();
        setSelectedFolderId(f.id);
        setCtxMenu({ x: e.clientX, y: e.clientY, target: { type: 'folder', id: f.id } });
      }}
      draggable={!f.deletedAt}
      onDragStart={(e) => {
        e.dataTransfer.setData(FOLDER_DRAG_MIME, f.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      {...folderDropProps(f)}
    >
      <Folder className="h-4 w-4 shrink-0 text-[#D6B47A]" />
      <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
      {f.clientName && (
        <span className="truncate rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px]">
          {clientLabel(f.clientId, f.clientName)}
        </span>
      )}
      <span className="text-[10px] text-[var(--text-secondary)]">{f.itemCount} item(ns)</span>
    </div>
  );

  const docRowCommon = (doc: DocumentItemDto) => ({
    'data-doc-id': doc.id,
    'data-testid': 'explorer-doc',
    role: 'row' as const,
    'aria-selected': selected.has(doc.id),
    draggable: !isTrashView,
    onDragStart: (e: ReactDragEvent) => onDocDragStart(e, doc),
    onClick: (e: ReactMouseEvent) => handleDocClick(e, doc),
    onDoubleClick: () => !isTrashView && openDoc(doc.id),
    onContextMenu: (e: ReactMouseEvent) => {
      e.preventDefault();
      if (!selected.has(doc.id)) {
        setSelected(new Set([doc.id]));
        setAnchorId(doc.id);
      }
      setFocusId(doc.id);
      setCtxMenu({ x: e.clientX, y: e.clientY, target: { type: 'doc', id: doc.id } });
    },
  });

  const docCheckbox = (doc: DocumentItemDto, className?: string) => (
    <input
      type="checkbox"
      data-testid="explorer-doc-checkbox"
      aria-label={`Selecionar ${doc.standardizedName}`}
      className={cn('h-3.5 w-3.5 shrink-0 cursor-pointer accent-[#B8924F]', className)}
      checked={selected.has(doc.id)}
      onClick={(e) => {
        e.stopPropagation();
        toggleDocCheckbox(doc, e.shiftKey);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={() => {
        /* tratado no onClick (precisa do Shift) */
      }}
    />
  );
  const selectAllCheckbox = (
    <input
      type="checkbox"
      data-testid="explorer-select-all"
      aria-label="Selecionar todos os documentos visíveis"
      title="Selecionar todos"
      className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-[#B8924F]"
      checked={allVisibleSelected}
      ref={(el) => {
        if (el) el.indeterminate = someVisibleSelected;
      }}
      disabled={visibleDocs.length === 0}
      onChange={toggleSelectAllVisible}
    />
  );

  const sortHeader = (key: SortKey, label: string, className?: string) => (
    <button
      type="button"
      className={cn(
        'flex items-center gap-1 text-left hover:text-[var(--text-primary)]',
        className,
      )}
      onClick={() =>
        setPrefs((p) => ({
          ...p,
          sortKey: key,
          sortDir: p.sortKey === key && p.sortDir === 'asc' ? 'desc' : 'asc',
        }))
      }
      aria-sort={
        prefs.sortKey === key ? (prefs.sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
      }
    >
      {label}
      {prefs.sortKey === key && <span aria-hidden>{prefs.sortDir === 'asc' ? '▲' : '▼'}</span>}
    </button>
  );

  const docList =
    prefs.view === 'gallery' ? (
      <div
        className="grid gap-2 p-2"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}
      >
        {visibleDocs.map((doc) => (
          <div
            key={doc.id}
            {...docRowCommon(doc)}
            className={cn(
              'group relative cursor-pointer rounded-lg border p-1.5 text-xs transition-colors',
              selected.has(doc.id)
                ? 'border-[#D6B47A] bg-[#D6B47A]/10'
                : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]',
            )}
          >
            <span
              className={cn(
                'absolute left-2.5 top-2.5 z-10 flex rounded bg-[var(--bg-surface)]/90 p-0.5 shadow-sm transition-opacity',
                selected.size > 0 || selected.has(doc.id) ? 'opacity-100' : 'opacity-60 group-hover:opacity-100',
              )}
            >
              {docCheckbox(doc)}
            </span>
            <DocThumb doc={doc} />
            <div className="mt-1 flex items-center gap-1">
              <DocTypeIcon doc={doc} className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-medium" title={doc.standardizedName}>
                {doc.standardizedName}
              </span>
              {favoriteDocs.has(doc.id) && (
                <Star className="h-3 w-3 shrink-0 fill-[#D6B47A] text-[#D6B47A]" />
              )}
            </div>
            <div className="truncate text-[10px] text-[var(--text-secondary)]">
              {doc.pageCount > 0 ? `${doc.pageCount} pág. · ` : ''}
              {formatBytesPt(doc.byteSize)}
            </div>
            {contentHits.get(doc.id) && <ContentSnippet snippet={contentHits.get(doc.id) ?? ''} />}
          </div>
        ))}
      </div>
    ) : prefs.view === 'list' ? (
      <div
        className="grid gap-0.5 p-2"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}
      >
        {visibleDocs.map((doc) => (
          <div
            key={doc.id}
            {...docRowCommon(doc)}
            className={cn(
              'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs',
              selected.has(doc.id) ? 'bg-[#D6B47A]/15' : 'hover:bg-[var(--bg-elevated)]',
            )}
          >
            {docCheckbox(doc)}
            <DocTypeIcon doc={doc} className="h-4 w-4 shrink-0" />
            <span className="truncate" title={contentHits.get(doc.id)?.replace(/[[]]/g, '') ?? doc.standardizedName}>
              {doc.standardizedName}
            </span>
            {favoriteDocs.has(doc.id) && (
              <Star className="h-3 w-3 shrink-0 fill-[#D6B47A] text-[#D6B47A]" />
            )}
          </div>
        ))}
      </div>
    ) : (
      <div role="table" aria-label="Documentos" className="text-xs">
        <div
          role="row"
          className="sticky top-0 z-10 grid items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
          style={{
            gridTemplateColumns: detailColumns,
          }}
        >
          <span className="flex items-center gap-2">
            {selectAllCheckbox}
            {sortHeader('name', 'Nome')}
          </span>
          {density !== 'narrow' && <span className="truncate">Cliente / Categoria</span>}
          {density === 'wide' && sortHeader('type', 'Tipo')}
          {density === 'wide' && <span>Pág.</span>}
          {sortHeader('size', 'Tamanho')}
          {density !== 'narrow' && sortHeader('date', 'Data')}
        </div>
        {visibleDocs.map((doc) => (
          <div
            key={doc.id}
            {...docRowCommon(doc)}
            className={cn(
              'grid cursor-pointer items-center gap-2 border-b border-[var(--border-subtle)]/60 px-3 py-1.5',
              selected.has(doc.id) ? 'bg-[#D6B47A]/15' : 'hover:bg-[var(--bg-elevated)]/70',
              focusId === doc.id && 'outline outline-1 -outline-offset-1 outline-[#D6B47A]/70',
            )}
            style={{
              gridTemplateColumns: detailColumns,
            }}
          >
            <div className="flex min-w-0 items-center gap-2">
              {docCheckbox(doc)}
              <DocTypeIcon doc={doc} className="h-4 w-4 shrink-0" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium" title={doc.standardizedName}>
                  {doc.standardizedName}
                </span>
                {contentHits.get(doc.id) && <ContentSnippet snippet={contentHits.get(doc.id) ?? ''} />}
              </span>
              {favoriteDocs.has(doc.id) && (
                <Star className="h-3 w-3 shrink-0 fill-[#D6B47A] text-[#D6B47A]" />
              )}
              {doc.hasDigitalSignature && (
                <span
                  className="shrink-0 rounded bg-[#168B76]/15 px-1 text-[9px] font-semibold text-[#168B76]"
                  title="Assinatura digital detectada"
                >
                  ASSINADO
                </span>
              )}
            </div>
            {density !== 'narrow' && (
              <div
                className="min-w-0 truncate text-[var(--text-secondary)]"
                title={`${clientLabel(doc.clientId, doc.clientName)} · ${subfolderName(doc.subfolderCode)}`}
              >
                {clientLabel(doc.clientId, doc.clientName)} · {subfolderName(doc.subfolderCode)}
              </div>
            )}
            {density === 'wide' && (
              <span className="uppercase text-[var(--text-secondary)]">
                {doc.extension.replace('.', '')}
              </span>
            )}
            {density === 'wide' && <span className="tabular-nums">{doc.pageCount || '—'}</span>}
            <span className="tabular-nums">{formatBytesPt(doc.byteSize)}</span>
            {density !== 'narrow' && (
              <span
                className="truncate tabular-nums text-[var(--text-secondary)]"
                title={formatDatePt(doc.createdAt)}
              >
                {density === 'wide'
                  ? formatDatePt(doc.createdAt)
                  : formatDatePt(doc.createdAt).slice(0, 10)}
              </span>
            )}
          </div>
        ))}
      </div>
    );

  const center = (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* Barra superior: navegação, busca, filtros, modos */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
        <nav
          aria-label="Caminho"
          className="flex min-w-[9rem] flex-[1_1_100%] items-center gap-1 text-xs xl:flex-1"
          data-testid="explorer-breadcrumbs"
        >
          {nodeInfo.crumbs.map((c, i) => (
            <span key={`${c.key}-${i}`} className="flex min-w-0 items-center gap-1">
              {i > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-50" />}
              <button
                type="button"
                className={cn(
                  'truncate rounded px-1 hover:bg-[var(--bg-elevated)]',
                  i === nodeInfo.crumbs.length - 1 && 'font-semibold',
                )}
                onClick={() => c.key !== 'clients' && setNode(c.key)}
              >
                {c.label}
              </button>
            </span>
          ))}
        </nav>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-50" />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder={contentSearch ? 'Buscar por nome ou conteúdo (Ctrl+F)' : 'Buscar pelo nome (Ctrl+F)'}
            aria-label="Buscar documentos"
            data-testid="explorer-search"
            className="h-8 w-64 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-7 pr-2 text-xs"
          />
        </div>
        <label
          className="flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-2 text-[11px]"
          title="Inclui o texto dos documentos (camada de texto/OCR) na busca"
        >
          <input
            type="checkbox"
            checked={contentSearch}
            onChange={(e) => setContentSearch(e.target.checked)}
            data-testid="explorer-content-toggle"
            className="h-3.5 w-3.5 accent-[#B8935A]"
          />
          No conteúdo
          {contentSearch && contentQuery.isFetching && <Loader2 className="h-3 w-3 animate-spin" />}
          {contentSearch && debouncedSearch.length >= 3 && !contentQuery.isFetching && contentQuery.data && (
            <span className="tabular-nums text-[var(--text-secondary)]">({contentHits.size})</span>
          )}
        </label>
        <select
          aria-label="Filtrar por formato"
          value={formatFilter}
          onChange={(e) => setFormatFilter(e.target.value as FormatFilter)}
          className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
        >
          <option value="all">Todos os formatos</option>
          <option value="pdf">PDF</option>
          <option value="docx">Word</option>
          <option value="image">Imagens</option>
          <option value="txt">Texto</option>
          <option value="other">Outros</option>
        </select>
        <select
          aria-label="Filtrar por categoria"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
        >
          <option value="all">Todas as categorias</option>
          {LOGICAL_SUBFOLDERS.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
        <div
          className="jf-toolbar-group flex rounded-md border border-[var(--border-subtle)]"
          role="radiogroup"
          aria-label="Modo de exibição"
        >
          {(
            [
              { id: 'details', icon: LayoutList, label: 'Detalhes' },
              { id: 'list', icon: List, label: 'Lista' },
              { id: 'gallery', icon: LayoutGrid, label: 'Galeria' },
            ] as const
          ).map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={prefs.view === v.id}
              title={v.label}
              aria-label={v.label}
              onClick={() => setPrefs((p) => ({ ...p, view: v.id }))}
              className={cn(
                'flex h-8 w-8 items-center justify-center',
                prefs.view === v.id ? 'bg-[#D6B47A]/20' : 'hover:bg-[var(--bg-elevated)]',
              )}
            >
              <v.icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      </div>

      {/* Barra de ações (contextual) */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/30 px-3 py-1.5">
        {prefs.view !== 'details' && visibleDocs.length > 0 && (
          <label className="mr-1 flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            {selectAllCheckbox}
            Todos
          </label>
        )}
        {selectedIds.length > 0 ? (
          <>
            <span className="mr-1 text-xs font-semibold" data-testid="explorer-selection-count">
              {selectedIds.length} selecionado(s)
            </span>
            {isTrashView ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => restoreDocs(selectedIds)}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restaurar
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => transferDocs(selectedIds, 'copy', null)}
                >
                  <FolderPlus className="h-3.5 w-3.5" /> Adicionar à pasta
                </Button>
                {inCustomFolder && nodeInfo.currentFolder && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        transferDocs(selectedIds, 'move', nodeInfo.currentFolder?.id ?? null)
                      }
                    >
                      <FolderInput className="h-3.5 w-3.5" /> Mover
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => removeFromFolder(selectedIds)}
                    >
                      <X className="h-3.5 w-3.5" /> Retirar da pasta
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => toggleDocFavorite(selectedIds)}
                >
                  <Star className="h-3.5 w-3.5" /> Favoritar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => exportDocs(selectedIds)}
                >
                  <Download className="h-3.5 w-3.5" /> Exportar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={
                    busy ||
                    selectedIds.some(
                      (id) => formatOf(docsById.get(id) as DocumentItemDto) !== 'pdf',
                    )
                  }
                  title="Somente PDFs podem ser unidos"
                  onClick={() => onRequestMerge(selectedIds)}
                >
                  <Layers className="h-3.5 w-3.5" /> Unir em dossiê
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => trashDocs(selectedIds)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" /> Lixeira
                </Button>
              </>
            )}
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Limpar seleção
            </Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || undoStack.length === 0}
              onClick={undoLast}
              title={
                undoStack[0]
                  ? `Desfazer: ${undoStack[0].label} (Ctrl+Z) — ${undoStack.length} ação(ões) no histórico`
                  : 'Nada para desfazer'
              }
              aria-label={undoStack[0] ? `Desfazer: ${undoStack[0].label}` : 'Nada para desfazer'}
              data-testid="explorer-undo"
            >
              <Undo2 className="h-3.5 w-3.5" />
              {undoStack.length > 0 && <span className="tabular-nums">{undoStack.length}</span>}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || isTrashView || node === 'archived'}
              onClick={() =>
                createFolder(
                  inCustomFolder && nodeInfo.currentFolder ? nodeInfo.currentFolder.id : null,
                  node.startsWith('client:') ? (node.split(':')[1] ?? null) : null,
                )
              }
              data-testid="explorer-new-folder"
            >
              <FolderPlus className="h-3.5 w-3.5" />{' '}
              {inCustomFolder ? 'Nova subpasta' : 'Nova pasta'}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={importFiles}>
              <Upload className="h-3.5 w-3.5" /> Importar arquivos
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={importFolder}>
              <FolderInput className="h-3.5 w-3.5" /> Importar pasta (recursiva)
            </Button>
            {inCustomFolder && nodeInfo.currentFolder && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => nodeInfo.currentFolder && exportFolder(nodeInfo.currentFolder)}
              >
                <Download className="h-3.5 w-3.5" /> Exportar pasta
              </Button>
            )}
            <span
              className="ml-auto text-[11px] text-[var(--text-secondary)]"
              data-testid="explorer-count"
            >
              {filteredFolders.length > 0 && `${filteredFolders.length} pasta(s) · `}
              {filteredDocs.length} documento(s)
            </span>
          </>
        )}
      </div>

      {/* Conteúdo */}
      <div
        ref={centerRef}
        tabIndex={0}
        onKeyDown={onCenterKeyDown}
        onDragOver={onCenterDragOver}
        onDragLeave={() => setExternalDrag(false)}
        onDrop={onCenterDrop}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setSelected(new Set());
            setSelectedFolderId(null);
          }
        }}
        className={cn(
          'relative min-h-0 flex-1 overflow-auto outline-none',
          externalDrag && 'ring-2 ring-inset ring-[#D6B47A]',
        )}
        data-testid="explorer-center"
        aria-label="Conteúdo da pasta"
      >
        {node === 'models' ? (
          <div className="mx-auto max-w-lg p-8 text-center text-xs text-[var(--text-secondary)]">
            <FileText className="mx-auto mb-3 h-8 w-8 opacity-60" />
            <p className="mb-1 text-sm font-semibold text-[var(--text-primary)]">
              Modelos e papéis timbrados ficam no Document Studio
            </p>
            <p>
              A biblioteca de modelos, os papéis timbrados e a identidade visual são gerenciados no
              Document Studio, com prévia e versionamento próprios. Os documentos gerados a partir
              deles aparecem aqui, na pasta do cliente.
            </p>
            {onNavigate && (
              <Button size="sm" className="mt-4" onClick={() => onNavigate('petitions')}>
                Abrir Petições e modelos
              </Button>
            )}
          </div>
        ) : docsQuery.isLoading || stateQuery.isLoading ? (
          <div className="p-6 text-xs text-[var(--text-secondary)]">Carregando documentos…</div>
        ) : docsQuery.isError || stateQuery.isError ? (
          <div role="alert" className="p-6 text-xs text-[#B91C1C]">
            Não foi possível carregar o repositório:{' '}
            {(docsQuery.error ?? stateQuery.error)?.message}
          </div>
        ) : (
          <>
            {filteredFolders.length > 0 && (
              <div className="space-y-0.5 border-b border-[var(--border-subtle)] p-2">
                {filteredFolders.map(folderTile)}
              </div>
            )}
            {filteredDocs.length === 0 && filteredFolders.length === 0 ? (
              <EmptyState
                icon={node === 'trash' ? Trash2 : search || formatFilter !== 'all' || categoryFilter !== 'all' ? Search : FolderOpen}
                title={
                  node === 'trash'
                    ? 'A Lixeira está vazia'
                    : search || formatFilter !== 'all' || categoryFilter !== 'all'
                      ? 'Nenhum documento encontrado'
                      : node.startsWith('folder:')
                        ? 'Pasta vazia'
                        : 'Nenhum documento no repositório'
                }
                description={
                  node === 'trash'
                    ? 'Documentos e pastas excluídos aparecem aqui e podem ser restaurados.'
                    : search || formatFilter !== 'all' || categoryFilter !== 'all'
                      ? contentSearch
                        ? 'Nada encontrado no nome nem no conteúdo. Revise o termo ou os filtros.'
                        : 'Nada encontrado no nome. Ative "No conteúdo" para procurar também no texto dos documentos.'
                      : node.startsWith('folder:')
                        ? 'Arraste documentos para cá a partir de "Todos" ou use "Adicionar à pasta".'
                        : 'Arraste arquivos para esta área ou use "Importar" — eles passam pela Triagem antes de entrar no repositório.'
                }
              />
            ) : (
              docList
            )}
            {filteredDocs.length > visibleCount && (
              <div className="p-3 text-center">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                >
                  Mostrar mais ({filteredDocs.length - visibleCount} restantes)
                </Button>
              </div>
            )}
          </>
        )}
        {externalDrag && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#D6B47A]/10 text-sm font-semibold">
            Solte para enviar à Triagem
          </div>
        )}
      </div>
    </div>
  );

  /* --------------------------------- render: painel direito ---------------------------------- */
  const rightPane = focusDoc ? (
    <DetailsPane
      key={focusDoc.id}
      doc={focusDoc}
      isFavorite={favoriteDocs.has(focusDoc.id)}
      inTrash={isTrashView}
      clientDisplay={clientLabel(focusDoc.clientId, focusDoc.clientName)}
      containingFolders={folders.filter(
        (f) => !f.deletedAt && (folderItems[f.id] ?? []).includes(focusDoc.id),
      )}
      folderPathLabel={(id) =>
        folderPath(id)
          .map((f) => f.name)
          .join(' › ')
      }
      onOpen={() => openDoc(focusDoc.id)}
      onRename={() => renameDoc(focusDoc)}
      onFavorite={() => toggleDocFavorite([focusDoc.id])}
      onExport={() => exportDocs([focusDoc.id])}
      onTrash={() => trashDocs([focusDoc.id])}
      onRestore={() => restoreDocs([focusDoc.id])}
      onGoFolder={(id) => setNode(`folder:${id}`)}
      onApplySuggestion={(s) =>
        void runAction(async () => {
          const res = await unwrapIpc(
            window.jurisflow.explorer.transferDocuments({
              fromFolderId: null,
              toFolderId: s.folderId,
              documentIds: [focusDoc.id],
              mode: 'copy',
            }),
          );
          if (res.undo) pushUndo(`organizar em "${s.folderPath}"`, transferUndoRunner(res.undo));
          setToast({
            tone: 'ok',
            text: `Documento organizado em "${s.folderPath}".`,
            canUndo: Boolean(res.undo),
          });
        })
      }
    />
  ) : selectedFolderId && foldersById.get(selectedFolderId) ? (
    <FolderDetails
      folder={foldersById.get(selectedFolderId) as ExplorerFolderDto}
      path={folderPath(selectedFolderId)
        .map((f) => f.name)
        .join(' › ')}
      clientDisplay={clientLabel(
        foldersById.get(selectedFolderId)?.clientId ?? null,
        foldersById.get(selectedFolderId)?.clientName ?? null,
      )}
    />
  ) : (
    <div className="p-4 text-xs text-[var(--text-secondary)]">
      Selecione um documento para ver prévia, informações, integridade, versões e sugestões de
      organização.
    </div>
  );

  /* --------------------------------- menu de contexto ---------------------------------------- */
  const ctxItems = (): {
    label: string;
    icon: ReactNode;
    onClick: () => void;
    danger?: boolean;
    disabled?: boolean;
  }[] => {
    if (!ctxMenu) return [];
    if (ctxMenu.target.type === 'doc') {
      const doc = docsById.get(ctxMenu.target.id);
      if (!doc) return [];
      const ids = selected.has(doc.id) ? selectedIds : [doc.id];
      if (isTrashView)
        return [
          {
            label: 'Restaurar',
            icon: <RotateCcw className="h-3.5 w-3.5" />,
            onClick: () => restoreDocs(ids),
          },
        ];
      return [
        {
          label: 'Abrir',
          icon: <FileText className="h-3.5 w-3.5" />,
          onClick: () => openDoc(doc.id),
        },
        {
          label: 'Renomear (F2)',
          icon: <Pencil className="h-3.5 w-3.5" />,
          onClick: () => renameDoc(doc),
          disabled: ids.length > 1,
        },
        {
          label: favoriteDocs.has(doc.id) ? 'Remover dos favoritos' : 'Favoritar',
          icon: <Star className="h-3.5 w-3.5" />,
          onClick: () => toggleDocFavorite(ids),
        },
        {
          label: 'Adicionar à pasta…',
          icon: <FolderPlus className="h-3.5 w-3.5" />,
          onClick: () => transferDocs(ids, 'copy', null),
        },
        ...(inCustomFolder && nodeInfo.currentFolder
          ? [
              {
                label: 'Mover para…',
                icon: <FolderInput className="h-3.5 w-3.5" />,
                onClick: () => transferDocs(ids, 'move', nodeInfo.currentFolder?.id ?? null),
              },
              {
                label: 'Retirar desta pasta',
                icon: <X className="h-3.5 w-3.5" />,
                onClick: () => removeFromFolder(ids),
              },
            ]
          : []),
        {
          label: 'Exportar cópia…',
          icon: <Download className="h-3.5 w-3.5" />,
          onClick: () => exportDocs(ids),
        },
        {
          label: 'Mover para a Lixeira (Del)',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          onClick: () => trashDocs(ids),
          danger: true,
        },
      ];
    }
    const f = foldersById.get(ctxMenu.target.id);
    if (!f) return [];
    if (f.deletedAt)
      return [
        {
          label: 'Restaurar pasta',
          icon: <RotateCcw className="h-3.5 w-3.5" />,
          onClick: () => folderAction(f, 'restore'),
        },
        {
          label: 'Excluir definitivamente…',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          onClick: () => purgeFolder(f),
          danger: true,
        },
      ];
    return [
      {
        label: 'Abrir',
        icon: <FolderOpen className="h-3.5 w-3.5" />,
        onClick: () => setNode(`folder:${f.id}`),
      },
      {
        label: 'Nova subpasta',
        icon: <FolderPlus className="h-3.5 w-3.5" />,
        onClick: () => createFolder(f.id, null),
        disabled: Boolean(f.archivedAt),
      },
      {
        label: 'Renomear (F2)',
        icon: <Pencil className="h-3.5 w-3.5" />,
        onClick: () => renameFolder(f),
      },
      {
        label: 'Mover para…',
        icon: <FolderInput className="h-3.5 w-3.5" />,
        onClick: () => moveFolder(f),
      },
      {
        label: 'Duplicar estrutura',
        icon: <Copy className="h-3.5 w-3.5" />,
        onClick: () => folderAction(f, 'duplicate'),
      },
      {
        label: f.isFavorite ? 'Remover dos favoritos' : 'Favoritar',
        icon: <Star className="h-3.5 w-3.5" />,
        onClick: () => folderAction(f, 'favorite'),
      },
      {
        label: f.archivedAt ? 'Desarquivar' : 'Arquivar',
        icon: f.archivedAt ? (
          <ArchiveRestore className="h-3.5 w-3.5" />
        ) : (
          <Archive className="h-3.5 w-3.5" />
        ),
        onClick: () => folderAction(f, f.archivedAt ? 'unarchive' : 'archive'),
      },
      {
        label: 'Exportar pasta…',
        icon: <Download className="h-3.5 w-3.5" />,
        onClick: () => exportFolder(f),
      },
      {
        label: 'Excluir (Lixeira)',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        onClick: () => trashFolder(f),
        danger: true,
      },
    ];
  };

  /* --------------------------------- render final -------------------------------------------- */
  const tabDoc = activeTab !== 'explorer' ? docsById.get(activeTab) : undefined;

  return (
    <ThumbContext.Provider value={thumbCache}>
      <div
        className="flex h-[calc(100vh-210px)] min-h-[520px] flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        data-testid="document-explorer"
      >
        {/* Abas: Explorador + documentos abertos */}
        <div
          className="flex items-center gap-0.5 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-1.5 pt-1.5"
          role="tablist"
          aria-label="Abas do explorador"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'explorer'}
            onClick={() => setActiveTab('explorer')}
            className={cn(
              'flex h-8 shrink-0 items-center gap-1.5 rounded-t-md px-3 text-xs',
              activeTab === 'explorer'
                ? 'bg-[var(--bg-surface)] font-semibold'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]',
            )}
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#D6B47A]" /> Explorador
          </button>
          {openTabs.map((id) => {
            const d = docsById.get(id);
            return (
              <div
                key={id}
                role="tab"
                aria-selected={activeTab === id}
                className={cn(
                  'group flex h-8 max-w-[220px] shrink-0 items-center gap-1.5 rounded-t-md pl-3 pr-1 text-xs',
                  activeTab === id
                    ? 'bg-[var(--bg-surface)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]',
                )}
              >
                <button
                  type="button"
                  className="flex min-w-0 items-center gap-1.5"
                  onClick={() => setActiveTab(id)}
                  title={d?.standardizedName}
                >
                  {d ? (
                    <DocTypeIcon doc={d} className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <FileIcon className="h-3.5 w-3.5" />
                  )}
                  <span className="truncate">{d?.standardizedName ?? 'Documento'}</span>
                </button>
                <button
                  type="button"
                  aria-label="Fechar aba"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded opacity-60 hover:bg-[var(--bg-elevated)] hover:opacity-100"
                  onClick={() => closeTab(id)}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>

        {activeTab !== 'explorer' && tabDoc ? (
          <DocViewerTab key={tabDoc.id} doc={tabDoc} onRequestMerge={onRequestMerge} />
        ) : (
          <div className="flex min-h-0 flex-1">
            {/* Painel esquerdo */}
            {prefs.leftOpen && (
              <>
                <aside
                  className="min-h-0 shrink-0 overflow-y-auto border-r border-[var(--border-subtle)]"
                  style={{ width: prefs.leftWidth }}
                  aria-label="Navegação"
                >
                  {tree}
                </aside>
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Redimensionar navegação"
                  className="w-1 shrink-0 cursor-col-resize hover:bg-[#D6B47A]/40"
                  onPointerDown={startResize('left')}
                />
              </>
            )}
            <div className="flex shrink-0 flex-col border-r border-[var(--border-subtle)]">
              <button
                type="button"
                className="jf-icon-btn m-1 flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-elevated)]"
                aria-label={prefs.leftOpen ? 'Recolher navegação' : 'Expandir navegação'}
                title={prefs.leftOpen ? 'Recolher navegação' : 'Expandir navegação'}
                onClick={() => setPrefs((p) => ({ ...p, leftOpen: !p.leftOpen }))}
              >
                {prefs.leftOpen ? (
                  <PanelLeftClose className="h-3.5 w-3.5" />
                ) : (
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                className="jf-icon-btn m-1 flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-elevated)]"
                aria-label={prefs.rightOpen ? 'Recolher detalhes' : 'Expandir detalhes'}
                title={prefs.rightOpen ? 'Recolher detalhes' : 'Expandir detalhes'}
                onClick={() => setPrefs((p) => ({ ...p, rightOpen: !p.rightOpen }))}
              >
                {prefs.rightOpen ? (
                  <PanelRightClose className="h-3.5 w-3.5" />
                ) : (
                  <PanelRightOpen className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            {center}
            {prefs.rightOpen && (
              <>
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Redimensionar detalhes"
                  className="w-1 shrink-0 cursor-col-resize hover:bg-[#D6B47A]/40"
                  onPointerDown={startResize('right')}
                />
                <aside
                  className="min-h-0 shrink-0 overflow-y-auto border-l border-[var(--border-subtle)]"
                  style={{ width: prefs.rightWidth }}
                  aria-label="Detalhes"
                  data-testid="explorer-details"
                >
                  {rightPane}
                </aside>
              </>
            )}
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div
            role={toast.tone === 'err' ? 'alert' : 'status'}
            data-testid="explorer-toast"
            className={cn(
              'flex items-center gap-2 border-t px-3 py-2 text-xs',
              toast.tone === 'ok' && 'border-[#168B76]/40 bg-[#168B76]/10',
              toast.tone === 'warn' && 'border-[#B45309]/40 bg-[#B45309]/10',
              toast.tone === 'err' &&
                'border-[#B91C1C]/40 bg-[#B91C1C]/10 text-[#B91C1C] dark:text-[#F87171]',
            )}
          >
            <span className="min-w-0 flex-1">{toast.text}</span>
            {toast.canUndo && undoStack.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={undoLast}
                data-testid="explorer-toast-undo"
              >
                <Undo2 className="h-3.5 w-3.5" /> Desfazer
              </Button>
            )}
            {toast.openDir && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  toast.openDir && void unwrapIpc(window.jurisflow.system.openFolder(toast.openDir))
                }
              >
                <FolderOpen className="h-3.5 w-3.5" /> Abrir pasta
              </Button>
            )}
            <button
              type="button"
              aria-label="Fechar aviso"
              className="rounded p-1 hover:bg-[var(--bg-elevated)]"
              onClick={() => setToast(null)}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Menu de contexto */}
      {ctxMenu && (
        <div
          role="menu"
          className="fixed z-[70] min-w-[200px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs shadow-xl"
          style={{
            left: Math.min(ctxMenu.x, window.innerWidth - 220),
            top: Math.min(ctxMenu.y, window.innerHeight - 330),
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {ctxItems().map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                setCtxMenu(null);
                it.onClick();
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-[var(--bg-elevated)] disabled:opacity-40',
                it.danger && 'text-[#B91C1C] dark:text-[#F87171]',
              )}
            >
              {it.icon} {it.label}
            </button>
          ))}
        </div>
      )}

      {/* Diálogos */}
      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} onRun={runAction} />
      {promptState && (
        <PromptDialog state={promptState} onClose={() => setPromptState(null)} onRun={runAction} />
      )}
      {pickState && (
        <FolderPickerDialog
          state={pickState}
          folders={folders}
          folderPath={folderPath}
          isInSubtree={isInSubtree}
          onClose={() => setPickState(null)}
          onRun={runAction}
          onCreate={async (name, parentId) => {
            const f = await unwrapIpc(window.jurisflow.explorer.createFolder({ name, parentId }));
            await refresh();
            return f.id;
          }}
        />
      )}
    </ThumbContext.Provider>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Subcomponentes
 * ---------------------------------------------------------------------------------------------- */

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_1fr] gap-2 py-0.5">
      <dt className="text-[var(--text-secondary)]">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function DetailsPane({
  doc,
  isFavorite,
  inTrash,
  clientDisplay,
  containingFolders,
  folderPathLabel,
  onOpen,
  onRename,
  onFavorite,
  onExport,
  onTrash,
  onRestore,
  onGoFolder,
  onApplySuggestion,
}: {
  doc: DocumentItemDto;
  isFavorite: boolean;
  inTrash: boolean;
  clientDisplay: string;
  containingFolders: ExplorerFolderDto[];
  folderPathLabel: (id: string) => string;
  onOpen: () => void;
  onRename: () => void;
  onFavorite: () => void;
  onExport: () => void;
  onTrash: () => void;
  onRestore: () => void;
  onGoFolder: (id: string) => void;
  onApplySuggestion: (s: ExplorerFolderSuggestionDto) => void;
}) {
  const versionsQuery = useQuery({
    queryKey: ['doc-versions', doc.id],
    queryFn: () => unwrapIpc(window.jurisflow.documents.versions(doc.id)),
  });
  const suggestQuery = useQuery({
    queryKey: ['explorer-suggest', doc.id, containingFolders.length],
    enabled: !inTrash,
    queryFn: () => unwrapIpc(window.jurisflow.explorer.suggestFolders(doc.id)),
  });
  const suggestions = (suggestQuery.data ?? []).filter(
    (s) => !containingFolders.some((f) => f.id === s.folderId),
  );

  return (
    <div className="space-y-3 p-3 text-xs">
      <DocThumb doc={doc} size="lg" />
      <div>
        <div className="text-sm font-semibold leading-snug" data-testid="details-name">
          {doc.standardizedName}
        </div>
        <div className="text-[11px] text-[var(--text-secondary)]">{doc.originalFilename}</div>
      </div>
      <div className="flex flex-wrap gap-1">
        {inTrash ? (
          <Button size="sm" variant="outline" onClick={onRestore}>
            <RotateCcw className="h-3.5 w-3.5" /> Restaurar
          </Button>
        ) : (
          <>
            <Button size="sm" onClick={onOpen} data-testid="details-open">
              <FileText className="h-3.5 w-3.5" /> Abrir
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={onFavorite}
              aria-pressed={isFavorite}
              title={isFavorite ? 'Remover dos favoritos' : 'Favoritar'}
            >
              <Star className={cn('h-3.5 w-3.5', isFavorite && 'fill-[#D6B47A] text-[#D6B47A]')} />
            </Button>
            <Button size="sm" variant="ghost" onClick={onRename} title="Renomear">
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="ghost" onClick={onExport} title="Exportar cópia">
              <Download className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="ghost" onClick={onTrash} title="Mover para a Lixeira">
              <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
            </Button>
          </>
        )}
      </div>

      <section>
        <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          Informações
        </h3>
        <dl>
          <InfoRow label="Cliente">{clientDisplay}</InfoRow>
          <InfoRow label="Processo/caso">
            {doc.caseTitle ? `${doc.caseCode ?? ''} ${doc.caseTitle}`.trim() : '—'}
          </InfoRow>
          <InfoRow label="Área">{doc.legalAreaName ?? '—'}</InfoRow>
          <InfoRow label="Categoria">{subfolderName(doc.subfolderCode)}</InfoRow>
          <InfoRow label="Formato">
            {doc.extension.replace('.', '').toUpperCase()} · {doc.mimeType}
          </InfoRow>
          <InfoRow label="Páginas">{doc.pageCount || '—'}</InfoRow>
          <InfoRow label="Tamanho">{formatBytesPt(doc.byteSize)}</InfoRow>
          <InfoRow label="Criado em">{formatDatePt(doc.createdAt)}</InfoRow>
          <InfoRow label="Status">{doc.status}</InfoRow>
          <InfoRow label="Texto">
            {doc.hasSearchableText ? 'Pesquisável (camada de texto/OCR)' : 'Sem texto pesquisável'}
          </InfoRow>
        </dl>
      </section>

      <section>
        <h3 className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          <ShieldCheck className="h-3 w-3" /> Integridade
        </h3>
        <div
          className="break-all rounded bg-[var(--bg-elevated)] p-1.5 font-mono text-[10px]"
          title="SHA-256 do original"
        >
          SHA-256 {doc.sha256}
        </div>
        <p className="mt-1 text-[10px] text-[var(--text-secondary)]">
          O original importado nunca é alterado; ferramentas PDF geram derivados versionados.
          {doc.hasDigitalSignature && ' Assinatura digital detectada no original.'}
        </p>
      </section>

      <section>
        <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          Pastas
        </h3>
        {containingFolders.length === 0 ? (
          <p className="text-[var(--text-secondary)]">Não consta em pastas personalizadas.</p>
        ) : (
          <ul className="space-y-0.5">
            {containingFolders.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  className="flex items-center gap-1 text-left hover:underline"
                  onClick={() => onGoFolder(f.id)}
                >
                  <Folder className="h-3 w-3 text-[#D6B47A]" /> {folderPathLabel(f.id)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!inTrash && suggestions.length > 0 && (
        <section data-testid="details-suggestions">
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Sugestões de organização
          </h3>
          <ul className="space-y-1">
            {suggestions.map((s) => (
              <li key={s.folderId} className="rounded border border-[var(--border-subtle)] p-1.5">
                <div className="font-medium">{s.folderPath}</div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  {s.reason} · confiança {s.confidence}
                </div>
                <Button
                  size="sm"
                  variant={s.confidence === 'alta' ? 'outline' : 'ghost'}
                  className="mt-1"
                  onClick={() => onApplySuggestion(s)}
                >
                  {s.confidence === 'alta' ? 'Adicionar' : 'Confirmar e adicionar'}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          Versões
        </h3>
        {versionsQuery.isLoading ? (
          <p className="text-[var(--text-secondary)]">Carregando…</p>
        ) : (versionsQuery.data ?? []).length === 0 ? (
          <p className="text-[var(--text-secondary)]">Somente o original.</p>
        ) : (
          <ul className="space-y-1">
            {(versionsQuery.data ?? []).map((v) => (
              <li key={v.id} className="rounded bg-[var(--bg-elevated)]/60 p-1.5">
                <div className="font-medium">
                  v{v.versionNumber} · {v.versionKind}
                </div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  {formatDatePt(v.createdAt)} · {formatBytesPt(v.byteSize)}
                  {v.preservesSignature ? '' : ' · não preserva assinatura'}
                </div>
                <div className="truncate font-mono text-[10px]" title={v.sha256}>
                  {v.sha256.slice(0, 16)}…
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function FolderDetails({
  folder,
  path,
  clientDisplay,
}: {
  folder: ExplorerFolderDto;
  path: string;
  clientDisplay: string;
}) {
  return (
    <div className="space-y-3 p-3 text-xs">
      <div className="flex items-center gap-2">
        <Folder className="h-8 w-8 text-[#D6B47A]" />
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{folder.name}</div>
          <div className="truncate text-[11px] text-[var(--text-secondary)]">{path}</div>
        </div>
      </div>
      <dl>
        <InfoRow label="Itens">{folder.itemCount}</InfoRow>
        <InfoRow label="Cliente">
          {folder.clientId ? clientDisplay : 'Sem vínculo (pasta geral)'}
        </InfoRow>
        <InfoRow label="Processo/caso">{folder.caseTitle ?? '—'}</InfoRow>
        <InfoRow label="Criada em">{formatDatePt(folder.createdAt)}</InfoRow>
        <InfoRow label="Atualizada">{formatDatePt(folder.updatedAt)}</InfoRow>
        <InfoRow label="Situação">
          {folder.deletedAt ? 'Na Lixeira' : folder.archivedAt ? 'Arquivada' : 'Ativa'}
        </InfoRow>
      </dl>
      <p className="text-[10px] text-[var(--text-secondary)]">
        Pastas são virtuais (metadados criptografados no banco SQLCipher). Os arquivos permanecem
        únicos no cofre; uma pasta vinculada a um cliente só aceita documentos desse cliente.
      </p>
    </div>
  );
}

function DocViewerTab({
  doc,
  onRequestMerge,
}: {
  doc: DocumentItemDto;
  onRequestMerge: (ids: string[]) => void;
}) {
  const [toolsOpen, setToolsOpen] = useState(false);
  const previewQuery = useQuery({
    queryKey: ['doc-preview', doc.id],
    queryFn: () => unwrapIpc(window.jurisflow.documents.preview(doc.id)),
  });
  const isPdf = doc.extension.toLowerCase() === '.pdf';
  return (
    <div className="flex min-h-0 flex-1" data-testid="explorer-viewer">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 text-xs">
          <DocTypeIcon doc={doc} className="h-4 w-4" />
          <span className="min-w-0 flex-1 truncate font-semibold">{doc.standardizedName}</span>
          <span className="text-[var(--text-secondary)]">
            {doc.clientName ?? 'Escritório'} · {formatBytesPt(doc.byteSize)}
          </span>
          {isPdf && (
            <Button
              size="sm"
              variant={toolsOpen ? 'secondary' : 'outline'}
              onClick={() => setToolsOpen((v) => !v)}
              aria-expanded={toolsOpen}
              data-testid="viewer-tools-toggle"
            >
              <Wrench className="h-3.5 w-3.5" /> Ferramentas PDF
            </Button>
          )}
        </div>
        <div className="min-h-0 flex-1">
          {previewQuery.isLoading ? (
            <div className="p-6 text-xs text-[var(--text-secondary)]">
              Descriptografando para visualização em memória…
            </div>
          ) : previewQuery.isError ? (
            <div role="alert" className="p-6 text-xs text-[#B91C1C]">
              Não foi possível abrir: {previewQuery.error.message}
            </div>
          ) : previewQuery.data ? (
            <Suspense
              fallback={
                <div className="p-6 text-xs text-[var(--text-secondary)]">
                  Carregando visualizador…
                </div>
              }
            >
              <DocumentPreviewCanvas
                extension={previewQuery.data.extension}
                mimeType={previewQuery.data.mimeType}
                base64Data={previewQuery.data.base64Data}
                ocrText={previewQuery.data.ocrText}
                fileName={doc.standardizedName}
                compact={false}
              />
            </Suspense>
          ) : null}
        </div>
      </div>
      {isPdf && toolsOpen && <PdfToolsPanel doc={doc} onRequestMerge={onRequestMerge} />}
    </div>
  );
}

function ConfirmDialog({
  state,
  onClose,
  onRun,
}: {
  state: ConfirmState | null;
  onClose: () => void;
  onRun: (fn: () => Promise<void>) => Promise<void>;
}) {
  const [running, setRunning] = useState(false);
  if (!state) return null;
  return (
    <Dialog
      open
      onClose={onClose}
      title={state.title}
      size="md"
      busy={running}
      testId="explorer-confirm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={running}>
            Cancelar
          </Button>
          <Button
            variant={state.danger ? 'danger' : 'primary'}
            disabled={running}
            data-testid="explorer-confirm-ok"
            onClick={() => {
              setRunning(true);
              void onRun(state.action).finally(() => {
                setRunning(false);
                onClose();
              });
            }}
          >
            {state.confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="text-sm">{state.body}</div>
    </Dialog>
  );
}

function PromptDialog({
  state,
  onClose,
  onRun,
}: {
  state: PromptState;
  onClose: () => void;
  onRun: (fn: () => Promise<void>) => Promise<void>;
}) {
  // Montado somente enquanto aberto (o pai renderiza condicionalmente): estado inicial vem do prompt.
  const [value, setValue] = useState(state.initial);
  const [running, setRunning] = useState(false);
  const trimmed = value.trim();
  const invalid =
    trimmed.length === 0 ||
    // eslint-disable-next-line no-control-regex
    /[<>:"/\\|?*\u0000-\u001f]/.test(trimmed) ||
    trimmed === '.' ||
    trimmed === '..';
  const submit = () => {
    if (invalid || running) return;
    setRunning(true);
    void onRun(() => state.action(trimmed)).finally(() => {
      setRunning(false);
      onClose();
    });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={state.title}
      size="md"
      busy={running}
      testId="explorer-prompt"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={running}>
            Cancelar
          </Button>
          <Button disabled={invalid || running} onClick={submit} data-testid="explorer-prompt-ok">
            {state.confirmLabel}
          </Button>
        </div>
      }
    >
      <label className="block text-xs">
        <span className="mb-1 block font-medium">{state.label}</span>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          maxLength={120}
          className="jf-input h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-sm"
          aria-invalid={invalid && value.length > 0}
          data-testid="explorer-prompt-input"
        />
      </label>
      {invalid && value.length > 0 && (
        <p className="mt-1 text-xs text-[#B91C1C]">
          O nome não pode ficar vazio nem conter {'< > : " / \\ | ? *'}
        </p>
      )}
    </Dialog>
  );
}

function FolderPickerDialog({
  state,
  folders,
  folderPath,
  isInSubtree,
  onClose,
  onRun,
  onCreate,
}: {
  state: PickState;
  folders: ExplorerFolderDto[];
  folderPath: (id: string) => ExplorerFolderDto[];
  isInSubtree: (candidate: string, root: string) => boolean;
  onClose: () => void;
  onRun: (fn: () => Promise<void>) => Promise<void>;
  onCreate: (name: string, parentId: string | null) => Promise<string>;
}) {
  const [choice, setChoice] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [newName, setNewName] = useState('');
  const [running, setRunning] = useState(false);
  const options = folders
    .filter((f) => !f.deletedAt && !f.archivedAt)
    .filter((f) => !state.excludeSubtreeOf || !isInSubtree(f.id, state.excludeSubtreeOf))
    .map((f) => ({
      f,
      path: folderPath(f.id)
        .map((p) => p.name)
        .join(' › '),
    }))
    .filter((o) => !filter || normalize(o.path).includes(normalize(filter)))
    .sort((a, b) => a.path.localeCompare(b.path, 'pt-BR'));
  const canConfirm = state.allowRoot ? true : choice !== null;
  return (
    <Dialog
      open
      onClose={onClose}
      title={state.title}
      subtitle={state.description}
      size="md"
      busy={running}
      testId="explorer-picker"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={running}>
            Cancelar
          </Button>
          <Button
            disabled={!canConfirm || running}
            data-testid="explorer-picker-ok"
            onClick={() => {
              setRunning(true);
              void onRun(() => state.action(choice)).finally(() => {
                setRunning(false);
                onClose();
              });
            }}
          >
            Confirmar
          </Button>
        </div>
      }
    >
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filtrar pastas…"
        aria-label="Filtrar pastas"
        className="jf-input mb-2 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
      />
      <div
        className="max-h-72 space-y-0.5 overflow-y-auto rounded-md border border-[var(--border-subtle)] p-1"
        role="listbox"
        aria-label="Pastas"
      >
        {state.allowRoot && (
          <button
            type="button"
            role="option"
            aria-selected={choice === null}
            onClick={() => setChoice(null)}
            className={cn(
              'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs',
              choice === null ? 'bg-[#D6B47A]/20 font-semibold' : 'hover:bg-[var(--bg-elevated)]',
            )}
          >
            <FolderOpen className="h-3.5 w-3.5" /> (Raiz — Pastas personalizadas)
          </button>
        )}
        {options.length === 0 && (
          <p className="p-2 text-xs text-[var(--text-secondary)]">
            Nenhuma pasta. Crie uma abaixo.
          </p>
        )}
        {options.map(({ f, path }) => (
          <button
            key={f.id}
            type="button"
            role="option"
            aria-selected={choice === f.id}
            data-testid={`picker-option-${f.name}`}
            onClick={() => setChoice(f.id)}
            className={cn(
              'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs',
              choice === f.id ? 'bg-[#D6B47A]/20 font-semibold' : 'hover:bg-[var(--bg-elevated)]',
            )}
          >
            <Folder className="h-3.5 w-3.5 shrink-0 text-[#D6B47A]" />
            <span className="min-w-0 flex-1 truncate">{path}</span>
            {f.clientName && (
              <span className="shrink-0 rounded bg-[var(--bg-elevated)] px-1 text-[10px]">
                {f.clientName}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nova pasta (na raiz ou dentro da selecionada)"
          aria-label="Nome da nova pasta"
          className="jf-input h-8 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!newName.trim() || running}
          onClick={() =>
            void onRun(async () => {
              const id = await onCreate(newName.trim(), choice);
              setChoice(id);
              setNewName('');
            })
          }
        >
          <FolderPlus className="h-3.5 w-3.5" /> Criar
        </Button>
      </div>
    </Dialog>
  );
}
