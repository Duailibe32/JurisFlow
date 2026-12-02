import type { LetterheadElement } from '@shared/templates/letterheadModel';
import type { LetterheadTemplateDto, VisualIdentityDto } from '@shared/schemas/studio';
import { generateQrMatrix } from '@shared/templates/qrMatrix';
import { useStudioAssetUrl } from './useAssetPreview';

function interpolateVars(raw: string | undefined, vars: Record<string, string>): string {
  if (!raw) return '';
  return raw.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_m, key: string) => vars[key] ?? `{{${key}}}`);
}

function resolveElementAssetId(
  el: LetterheadElement,
  identity: VisualIdentityDto | null,
): string | null {
  if (el.assetId) return el.assetId;
  if (!identity) return null;
  switch (el.assetKind) {
    case 'primary_logo':
      return identity.primaryLogoAssetId ?? identity.transparentLogoAssetId ?? identity.secondaryLogoAssetId;
    case 'secondary_logo':
      return identity.secondaryLogoAssetId ?? identity.primaryLogoAssetId;
    case 'transparent_logo':
      return identity.transparentLogoAssetId ?? identity.primaryLogoAssetId;
    case 'watermark':
      return identity.watermarkAssetId ?? identity.transparentLogoAssetId;
    case 'signature':
      return identity.signatureAssetId;
    default:
      return el.type === 'logo'
        ? identity.primaryLogoAssetId
        : el.type === 'watermark'
          ? identity.watermarkAssetId
          : el.type === 'signature'
            ? identity.signatureAssetId
            : null;
  }
}

function AssetLayerImage({
  assetId,
  alt,
  opacity,
  placeholderLabel,
}: {
  assetId: string | null;
  alt: string;
  opacity: number;
  placeholderLabel: string;
}) {
  const url = useStudioAssetUrl(assetId);
  if (!url) {
    return (
      <div
        style={{ opacity }}
        className="w-full h-full border border-dashed border-slate-300 bg-slate-50/70 flex items-center justify-center text-[9px] text-slate-400 text-center px-1"
      >
        {placeholderLabel}
      </div>
    );
  }
  return <img src={url} alt={alt} style={{ opacity }} className="w-full h-full object-contain pointer-events-none select-none" />;
}

function QrSvg({ content, color }: { content: string; color?: string }) {
  const matrix = generateQrMatrix(content);
  const n = matrix.length;
  return (
    <svg viewBox={`0 0 ${n} ${n}`} className="w-full h-full">
      {matrix.flatMap((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c}
              y={r}
              width={1}
              height={1}
              fill={color || '#0F172A'}
            />
          ) : null,
        ),
      )}
    </svg>
  );
}

export function LetterheadPreviewOverlay({
  letterhead,
  identity,
  variables,
  mmToPx,
  authorizeVisualSignature = false,
  pageKind = 'first',
  showMarginsGuide = true,
  selectedElementId,
  onElementPointerDown,
  onResizeHandlePointerDown,
}: {
  letterhead: LetterheadTemplateDto | null;
  identity: VisualIdentityDto | null;
  variables: Record<string, string>;
  mmToPx: number;
  authorizeVisualSignature?: boolean;
  pageKind?: 'first' | 'continuation';
  showMarginsGuide?: boolean;
  selectedElementId?: string | null;
  onElementPointerDown?: (e: React.PointerEvent, el: LetterheadElement) => void;
  onResizeHandlePointerDown?: (e: React.PointerEvent, el: LetterheadElement) => void;
}) {
  const bgUrl = useStudioAssetUrl(letterhead?.backgroundAssetId);

  if (!letterhead) return null;

  const headerEls =
    pageKind === 'first'
      ? letterhead.elements
      : letterhead.headerFirstPageOnly
        ? []
        : letterhead.differentContinuationHeader && letterhead.continuationElements.length > 0
          ? letterhead.continuationElements
          : letterhead.elements;

  const allElements = [...headerEls, ...letterhead.footerElements].sort(
    (a, b) => a.zIndex - b.zIndex,
  );

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      {/* Fundo importado (PNG/JPG/SVG rasterizado ou PDF badge) */}
      {letterhead.backgroundAssetId && bgUrl && (
        <img
          src={bgUrl}
          alt="Fundo do papel timbrado"
          style={{ opacity: letterhead.backgroundOpacity }}
          className={`absolute left-0 top-0 w-full ${
            letterhead.backgroundFit === 'header_only'
              ? 'h-[65mm] object-cover'
              : letterhead.backgroundFit === 'contain'
                ? 'h-full object-contain'
                : 'h-full object-cover'
          }`}
        />
      )}
      {letterhead.backgroundAssetId && !bgUrl && letterhead.sourceFormat === 'pdf' && (
        <div
          style={{ opacity: letterhead.backgroundOpacity }}
          className="absolute inset-0 border-2 border-dashed border-amber-400/70 bg-amber-50/20 flex items-start justify-end p-2"
        >
          <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded font-medium">
            Fundo PDF importado ativo na exportação ({Math.round(letterhead.backgroundOpacity * 100)}%)
          </span>
        </div>
      )}

      {/* Guia da área útil de escrita */}
      {showMarginsGuide && (
        <div
          style={{
            left: `${letterhead.margins.leftMm * mmToPx}px`,
            top: `${letterhead.margins.topMm * mmToPx}px`,
            right: `${letterhead.margins.rightMm * mmToPx}px`,
            bottom: `${letterhead.margins.bottomMm * mmToPx}px`,
          }}
          className="absolute border border-dashed border-sky-400/50"
        />
      )}

      {/* Elementos estruturados */}
      {allElements.map((el) => {
        if (el.type === 'signature' && !authorizeVisualSignature && !onElementPointerDown) {
          return null;
        }
        const interactive = Boolean(onElementPointerDown);
        const isSelected = selectedElementId === el.id;
        const left = el.xMm * mmToPx;
        const top = el.yMm * mmToPx;
        const width = el.widthMm * mmToPx;
        const height = el.heightMm * mmToPx;

        return (
          <div
            key={el.id}
            onPointerDown={interactive ? (e) => onElementPointerDown?.(e, el) : undefined}
            style={{
              left: `${left}px`,
              top: `${top}px`,
              width: `${width}px`,
              height: `${Math.max(2, height)}px`,
              zIndex: 10 + el.zIndex,
              opacity:
                el.type === 'accent_bar' || el.type === 'rect' || el.type === 'circle' || el.type === 'line'
                  ? el.opacity
                  : 1,
            }}
            className={`absolute ${interactive ? 'pointer-events-auto cursor-move' : ''} ${
              isSelected ? 'ring-2 ring-blue-600 ring-offset-1' : ''
            }`}
          >
            {(el.type === 'accent_bar' || el.type === 'rect') && (
              <div
                style={{
                  backgroundColor: el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'transparent',
                  border: el.strokeColor
                    ? `${el.strokeWidthPt ?? 0.8}px solid ${el.strokeColor}`
                    : undefined,
                }}
                className="w-full h-full"
              />
            )}
            {el.type === 'circle' && (
              <div
                style={{
                  backgroundColor: el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'transparent',
                  border: el.strokeColor
                    ? `${el.strokeWidthPt ?? 0.8}px solid ${el.strokeColor}`
                    : undefined,
                }}
                className="w-full h-full rounded-full"
              />
            )}
            {el.type === 'line' && (
              <div className="w-full h-full flex items-center">
                <div
                  style={{
                    height: `${Math.max(1, el.strokeWidthPt ?? 1)}px`,
                    backgroundColor: el.strokeColor || '#CBD5E1',
                  }}
                  className="w-full"
                />
              </div>
            )}
            {(el.type === 'text' || el.type === 'contact_block') && (
              <div
                style={{
                  opacity: el.opacity,
                  color: el.color || '#1E293B',
                  fontFamily: el.fontFamily || 'Calibri',
                  fontSize: `${(el.fontSizePt ?? 9) * (mmToPx / 2.8346) * 0.72}pt`,
                  fontWeight: el.fontWeight === 'bold' ? 700 : 400,
                  textAlign: el.align ?? 'left',
                  lineHeight: 1.25,
                }}
                className="w-full h-full overflow-hidden whitespace-pre-wrap select-none"
              >
                {interpolateVars(el.text, variables)}
              </div>
            )}
            {(el.type === 'logo' || el.type === 'image' || el.type === 'watermark' || el.type === 'signature') && (
              <AssetLayerImage
                assetId={resolveElementAssetId(el, identity)}
                alt={el.label}
                opacity={el.opacity}
                placeholderLabel={el.label}
              />
            )}
            {el.type === 'qrcode' && (
              <div style={{ opacity: el.opacity }} className="w-full h-full">
                <QrSvg
                  content={interpolateVars(
                    el.qrContent || identity?.website || identity?.officeName || 'JurisFlow',
                    variables,
                  )}
                  color={el.color}
                />
              </div>
            )}

            {interactive && isSelected && !el.locked && onResizeHandlePointerDown && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onResizeHandlePointerDown(e, el);
                }}
                title="Arrastar para redimensionar"
                className="absolute -right-1.5 -bottom-1.5 h-3 w-3 bg-blue-600 border border-white rounded-sm cursor-nwse-resize"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
