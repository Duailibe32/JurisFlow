import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Button } from '../ui/Button';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function DocumentPreviewCanvas({
  extension,
  mimeType,
  base64Data,
  ocrText,
}: {
  extension: string;
  mimeType: string;
  base64Data: string;
  ocrText: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [renderError, setRenderError] = useState<string | null>(null);

  const ext = extension.toLowerCase();
  const isPdf = ext === '.pdf';
  const isImage = ['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff'].includes(ext);

  useEffect(() => {
    if (!isPdf || !base64Data) return;
    let cancelled = false;
    let taskRef: pdfjsLib.PDFDocumentLoadingTask | null = null;

    const render = async () => {
      try {
        setRenderError(null);
        const bytes = base64ToUint8Array(base64Data);
        const task = pdfjsLib.getDocument({ data: bytes });
        taskRef = task;
        const docRef = await task.promise;
        if (cancelled) return;
        setNumPages(docRef.numPages);
        const clampedPage = Math.max(1, Math.min(pageNum, docRef.numPages));
        const page = await docRef.getPage(clampedPage);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error ? err.message : 'Não foi possível renderizar o PDF.',
          );
        }
      }
    };

    void render();

    return () => {
      cancelled = true;
      if (taskRef) {
        void taskRef.destroy();
      }
    };
  }, [isPdf, base64Data, pageNum, scale]);

  if (isImage) {
    return (
      <div className="border border-[var(--border-subtle)] rounded-md bg-[var(--bg-app)] p-2 flex items-center justify-center max-h-[460px] overflow-auto">
        <img
          src={`data:${mimeType};base64,${base64Data}`}
          alt="Pré-visualização do documento"
          className="max-w-full max-h-[430px] object-contain rounded"
        />
      </div>
    );
  }

  if (isPdf) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between bg-[var(--bg-elevated)] px-2.5 py-1.5 rounded text-xs">
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              disabled={pageNum <= 1}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span>
              Página {pageNum} / {numPages}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={pageNum >= numPages}
              onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.2).toFixed(1))))}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <span>{Math.round(scale * 100)}%</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.2).toFixed(1))))}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="border border-[var(--border-subtle)] rounded-md bg-[var(--bg-app)] p-2 max-h-[430px] overflow-auto flex justify-center">
          {renderError ? (
            <div className="text-xs text-[#B91C1C] p-4">{renderError}</div>
          ) : (
            <canvas ref={canvasRef} className="shadow-sm bg-white" />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="border border-[var(--border-subtle)] rounded-md bg-[var(--bg-app)] p-3 max-h-[430px] overflow-auto">
      <pre className="text-xs whitespace-pre-wrap font-mono text-[var(--text-primary)]">
        {ocrText || 'Pré-visualização de texto indisponível para este arquivo.'}
      </pre>
    </div>
  );
}
