export type LetterheadElementType =
  | 'logo'
  | 'image'
  | 'text'
  | 'line'
  | 'rect'
  | 'circle'
  | 'signature'
  | 'watermark'
  | 'qrcode'
  | 'contact_block'
  | 'accent_bar';

export interface LetterheadElement {
  id: string;
  type: LetterheadElementType;
  label: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg?: number;
  zIndex: number;
  locked: boolean;
  opacity: number;
  color?: string;
  fillColor?: string;
  strokeColor?: string;
  strokeWidthPt?: number;
  fontFamily?: string;
  fontSizePt?: number;
  fontWeight?: 'normal' | 'bold';
  align?: 'left' | 'center' | 'right';
  text?: string;
  assetKind?: 'primary_logo' | 'secondary_logo' | 'transparent_logo' | 'watermark' | 'signature' | 'custom';
  assetId?: string | null;
  qrContent?: string;
}

export interface LetterheadMarginsMm {
  topMm: number;
  rightMm: number;
  bottomMm: number;
  leftMm: number;
}

export interface LetterheadPresetDefinition {
  id: string;
  name: string;
  styleKey: string;
  description: string;
  isDefault: boolean;
  margins: LetterheadMarginsMm;
  headerFirstPageOnly: boolean;
  differentContinuationHeader: boolean;
  showPageNumbers: boolean;
  elements: LetterheadElement[];
  continuationElements: LetterheadElement[];
  footerElements: LetterheadElement[];
}

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

function el(
  partial: Partial<LetterheadElement> & Pick<LetterheadElement, 'id' | 'type' | 'label' | 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>,
): LetterheadElement {
  return {
    zIndex: 1,
    locked: false,
    opacity: 1,
    align: 'left',
    fontFamily: 'Calibri',
    fontSizePt: 9,
    fontWeight: 'normal',
    ...partial,
  };
}

function makeStandardPreset(cfg: {
  id: string;
  name: string;
  styleKey: string;
  description: string;
  isDefault?: boolean;
  primary: string;
  secondary: string;
  text: string;
  muted: string;
  variant:
    | 'minimal'
    | 'modern'
    | 'classic'
    | 'executive'
    | 'premium'
    | 'gold'
    | 'navy'
    | 'emerald'
    | 'burgundy'
    | 'bw'
    | 'neutral'
    | 'institutional';
}): LetterheadPresetDefinition {
  const headerElements: LetterheadElement[] = [];

  if (cfg.variant === 'modern' || cfg.variant === 'navy' || cfg.variant === 'emerald') {
    headerElements.push(
      el({
        id: `${cfg.id}-top-band`,
        type: 'accent_bar',
        label: 'Faixa superior institucional',
        xMm: 0,
        yMm: 0,
        widthMm: 210,
        heightMm: 5,
        fillColor: cfg.primary,
        zIndex: 1,
      }),
      el({
        id: `${cfg.id}-accent-strip`,
        type: 'accent_bar',
        label: 'Filete secundário',
        xMm: 0,
        yMm: 5,
        widthMm: 210,
        heightMm: 1.2,
        fillColor: cfg.secondary,
        zIndex: 2,
      }),
    );
  } else if (cfg.variant === 'executive' || cfg.variant === 'burgundy') {
    headerElements.push(
      el({
        id: `${cfg.id}-side-rail`,
        type: 'accent_bar',
        label: 'Barra lateral esquerda',
        xMm: 0,
        yMm: 0,
        widthMm: 4.5,
        heightMm: 297,
        fillColor: cfg.primary,
        zIndex: 1,
      }),
    );
  } else if (cfg.variant === 'premium' || cfg.variant === 'gold') {
    headerElements.push(
      el({
        id: `${cfg.id}-frame`,
        type: 'rect',
        label: 'Moldura fina editorial',
        xMm: 10,
        yMm: 10,
        widthMm: 190,
        heightMm: 277,
        strokeColor: cfg.secondary,
        strokeWidthPt: 0.75,
        fillColor: 'transparent',
        opacity: 0.85,
        zIndex: 1,
      }),
    );
  }

  headerElements.push(
    el({
      id: `${cfg.id}-logo`,
      type: 'logo',
      label: 'Logotipo Principal',
      assetKind: 'primary_logo',
      xMm: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 91 : 22,
      yMm: cfg.variant === 'modern' ? 9 : 11,
      widthMm: 28,
      heightMm: 13,
      zIndex: 3,
    }),
    el({
      id: `${cfg.id}-title`,
      type: 'text',
      label: 'Nome do Escritório',
      text: '{{escritorio.nome}}',
      xMm: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 22 : 54,
      yMm: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 25 : 11.5,
      widthMm: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 166 : 134,
      heightMm: 6,
      color: cfg.primary,
      fontSizePt: 12,
      fontWeight: 'bold',
      align: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 'center' : 'left',
      zIndex: 4,
    }),
    el({
      id: `${cfg.id}-sub`,
      type: 'text',
      label: 'Advogado e OAB',
      text: '{{advogado.nome}} • {{advogado.oab}}',
      xMm: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 22 : 54,
      yMm: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 30.5 : 17.5,
      widthMm: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 166 : 134,
      heightMm: 5,
      color: cfg.muted,
      fontSizePt: 8.5,
      align: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 'center' : 'left',
      zIndex: 4,
    }),
    el({
      id: `${cfg.id}-rule`,
      type: 'line',
      label: 'Linha divisória do cabeçalho',
      xMm: 22,
      yMm: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 37 : 25.5,
      widthMm: 166,
      heightMm: 0.6,
      strokeColor: cfg.secondary,
      strokeWidthPt: cfg.variant === 'bw' ? 1 : 0.8,
      zIndex: 3,
    }),
  );

  if (cfg.variant === 'premium' || cfg.variant === 'gold' || cfg.variant === 'institutional') {
    headerElements.push(
      el({
        id: `${cfg.id}-watermark`,
        type: 'watermark',
        label: 'Marca-d’água central',
        assetKind: 'watermark',
        xMm: 55,
        yMm: 105,
        widthMm: 100,
        heightMm: 80,
        opacity: 0.08,
        zIndex: 0,
      }),
    );
  }

  const continuationElements: LetterheadElement[] = [
    el({
      id: `${cfg.id}-cont-text`,
      type: 'text',
      label: 'Cabeçalho compacto de continuação',
      text: '{{escritorio.nome}} — {{advogado.nome}} ({{advogado.oab}})',
      xMm: 22,
      yMm: 11,
      widthMm: 166,
      heightMm: 5,
      color: cfg.muted,
      fontSizePt: 8,
      align: 'right',
      zIndex: 2,
    }),
    el({
      id: `${cfg.id}-cont-line`,
      type: 'line',
      label: 'Linha compacta continuação',
      xMm: 22,
      yMm: 17,
      widthMm: 166,
      heightMm: 0.4,
      strokeColor: cfg.secondary,
      strokeWidthPt: 0.5,
      zIndex: 2,
    }),
  ];

  const footerElements: LetterheadElement[] = [
    el({
      id: `${cfg.id}-footer-line`,
      type: 'line',
      label: 'Linha do rodapé',
      xMm: 22,
      yMm: 277,
      widthMm: 166,
      heightMm: 0.5,
      strokeColor: cfg.secondary,
      strokeWidthPt: 0.5,
      zIndex: 2,
    }),
    el({
      id: `${cfg.id}-footer-contact`,
      type: 'contact_block',
      label: 'Contatos institucionais',
      text: '{{escritorio.endereco}} • {{escritorio.telefone}} • {{escritorio.email}}',
      xMm: 22,
      yMm: 279,
      widthMm: 136,
      heightMm: 8,
      color: cfg.muted,
      fontSizePt: 7.5,
      align: 'left',
      zIndex: 3,
    }),
  ];

  return {
    id: cfg.id,
    name: cfg.name,
    styleKey: cfg.styleKey,
    description: cfg.description,
    isDefault: Boolean(cfg.isDefault),
    margins: {
      topMm: cfg.variant === 'classic' || cfg.variant === 'institutional' ? 43 : 32,
      rightMm: 22,
      bottomMm: 25,
      leftMm: cfg.variant === 'executive' || cfg.variant === 'burgundy' ? 26 : 24,
    },
    headerFirstPageOnly: false,
    differentContinuationHeader: cfg.variant === 'classic' || cfg.variant === 'premium',
    showPageNumbers: true,
    elements: headerElements,
    continuationElements,
    footerElements,
  };
}

export const SYSTEM_LETTERHEAD_PRESETS: readonly LetterheadPresetDefinition[] = [
  makeStandardPreset({
    id: 'lh-sys-minimalista',
    name: 'Minimalista Jurídico',
    styleKey: 'minimalista',
    description: 'Layout limpo com tipografia sóbria e filete discreto.',
    isDefault: true,
    primary: '#0F172A',
    secondary: '#CBD5E1',
    text: '#1E293B',
    muted: '#64748B',
    variant: 'minimal',
  }),
  makeStandardPreset({
    id: 'lh-sys-moderno',
    name: 'Moderno Corporativo',
    styleKey: 'moderno',
    description: 'Faixa superior institucional e linhas geométricas contemporâneas.',
    primary: '#1E293B',
    secondary: '#3B82F6',
    text: '#0F172A',
    muted: '#475569',
    variant: 'modern',
  }),
  makeStandardPreset({
    id: 'lh-sys-classico',
    name: 'Clássico Forense',
    styleKey: 'classico',
    description: 'Cabeçalho centralizado tradicional para petições e pareceres.',
    primary: '#14263D',
    secondary: '#B89552',
    text: '#111827',
    muted: '#4B5563',
    variant: 'classic',
  }),
  makeStandardPreset({
    id: 'lh-sys-executivo',
    name: 'Executivo Lateral',
    styleKey: 'executivo',
    description: 'Barra vertical estrutural à esquerda com alto contraste.',
    primary: '#1F2937',
    secondary: '#9CA3AF',
    text: '#111827',
    muted: '#4B5563',
    variant: 'executive',
  }),
  makeStandardPreset({
    id: 'lh-sys-premium',
    name: 'Premium Editorial',
    styleKey: 'premium',
    description: 'Moldura sutil, cabeçalho refinado e marca-d’água central.',
    primary: '#18181B',
    secondary: '#C5A059',
    text: '#18181B',
    muted: '#52525B',
    variant: 'premium',
  }),
  makeStandardPreset({
    id: 'lh-sys-preto-dourado',
    name: 'Preto e Dourado',
    styleKey: 'preto_dourado',
    description: 'Identidade de alto prestígio com acentos em ouro fosco.',
    primary: '#111111',
    secondary: '#C9A227',
    text: '#1F2937',
    muted: '#57534E',
    variant: 'gold',
  }),
  makeStandardPreset({
    id: 'lh-sys-azul-marinho',
    name: 'Azul-Marinho Jurídico',
    styleKey: 'azul_marinho',
    description: 'Paleta marinho clássico com detalhes dourados sutis.',
    primary: '#14263D',
    secondary: '#D7B57A',
    text: '#0F172A',
    muted: '#475569',
    variant: 'navy',
  }),
  makeStandardPreset({
    id: 'lh-sys-verde-esmeralda',
    name: 'Verde-Esmeralda',
    styleKey: 'verde_esmeralda',
    description: 'Visual equilibrado em esmeralda escuro e grafite.',
    primary: '#064E3B',
    secondary: '#10B981',
    text: '#0F172A',
    muted: '#4B5563',
    variant: 'emerald',
  }),
  makeStandardPreset({
    id: 'lh-sys-bordo',
    name: 'Bordô Clássico',
    styleKey: 'bordo',
    description: 'Tom bordô solene com filetes discretos.',
    primary: '#5B1A26',
    secondary: '#C29B61',
    text: '#1F2937',
    muted: '#57534E',
    variant: 'burgundy',
  }),
  makeStandardPreset({
    id: 'lh-sys-preto-branco',
    name: 'Preto e Branco (Impressão P&B)',
    styleKey: 'preto_branco',
    description: 'Otimizado para impressão monocromática de alta nitidez.',
    primary: '#000000',
    secondary: '#404040',
    text: '#000000',
    muted: '#404040',
    variant: 'bw',
  }),
  makeStandardPreset({
    id: 'lh-sys-neutro',
    name: 'Neutro Corporativo',
    styleKey: 'neutro',
    description: 'Tons pedra e ardósia adaptáveis a qualquer área jurídica.',
    primary: '#334155',
    secondary: '#94A3B8',
    text: '#1E293B',
    muted: '#64748B',
    variant: 'neutral',
  }),
  makeStandardPreset({
    id: 'lh-sys-institucional',
    name: 'Institucional Completo',
    styleKey: 'institucional',
    description: 'Cabeçalho centralizado completo, marca-d’água e rodapé detalhado.',
    primary: '#1E3A5F',
    secondary: '#93C5FD',
    text: '#111827',
    muted: '#475569',
    variant: 'institutional',
  }),
];
