/**
 * Catálogo de campos da Revisão Pré-Geração do Estúdio (JurisFlow 1.5.0).
 *
 * Os identificadores técnicos ({{cliente.cpf}}) continuam sendo a chave interna;
 * a interface apresenta somente o rótulo amigável, a categoria e a dica.
 * O mesmo catálogo é usado no processo Main para impedir que campos obrigatórios
 * sejam gerados em branco mesmo quando a confirmação de pendências é enviada.
 */
import {
  formatCep,
  formatCnj,
  formatCpfOrCnpj,
  isValidCpfOrCnpj,
  onlyDigits,
  validateCnjNumber,
} from '@core/validators';

export type ReviewFieldCategory = 'cliente' | 'processo' | 'escritorio' | 'financeiro' | 'complementar';
export type ReviewFieldMask = 'cpf_cnpj' | 'cnj' | 'phone' | 'cep' | 'currency' | 'date' | 'none';

/** Destino cadastral permitido para "atualizar também o cadastro". */
export type ReviewRecordTarget =
  | { entity: 'client'; column: 'cpf_cnpj' | 'rg' | 'nationality' | 'marital_status' | 'profession' }
  | { entity: 'process'; column: 'cnj_number' | 'comarca' | 'vara_or_unit' | 'court_or_organ' };

export interface ReviewFieldDef {
  token: string;
  label: string;
  category: ReviewFieldCategory;
  required: boolean;
  mask: ReviewFieldMask;
  placeholder?: string;
  hint?: string;
  recordTarget?: ReviewRecordTarget;
}

export const REVIEW_CATEGORY_LABELS: Record<ReviewFieldCategory, string> = {
  cliente: 'Dados do cliente',
  processo: 'Dados processuais',
  escritorio: 'Dados do escritório',
  financeiro: 'Informações financeiras',
  complementar: 'Informações complementares',
};

export const REVIEW_CATEGORY_ORDER: ReviewFieldCategory[] = [
  'cliente',
  'processo',
  'escritorio',
  'financeiro',
  'complementar',
];

const DEFS: ReviewFieldDef[] = [
  { token: 'cliente.nome', label: 'Nome completo do cliente', category: 'cliente', required: true, mask: 'none', placeholder: 'Nome conforme documento oficial' },
  { token: 'cliente.cpf', label: 'CPF ou CNPJ do cliente', category: 'cliente', required: true, mask: 'cpf_cnpj', placeholder: '000.000.000-00', recordTarget: { entity: 'client', column: 'cpf_cnpj' } },
  { token: 'cliente.cpf_cnpj', label: 'CPF ou CNPJ do cliente', category: 'cliente', required: true, mask: 'cpf_cnpj', placeholder: '000.000.000-00', recordTarget: { entity: 'client', column: 'cpf_cnpj' } },
  { token: 'cliente.rg', label: 'RG do cliente', category: 'cliente', required: false, mask: 'none', recordTarget: { entity: 'client', column: 'rg' } },
  { token: 'cliente.endereco', label: 'Endereço residencial do cliente', category: 'cliente', required: true, mask: 'none', placeholder: 'Rua, número, bairro, cidade/UF, CEP', hint: 'Endereço estruturado é editado no cadastro do cliente.' },
  { token: 'cliente.profissao', label: 'Profissão do cliente', category: 'cliente', required: false, mask: 'none', recordTarget: { entity: 'client', column: 'profession' } },
  { token: 'cliente.estado_civil', label: 'Estado civil do cliente', category: 'cliente', required: false, mask: 'none', recordTarget: { entity: 'client', column: 'marital_status' } },
  { token: 'cliente.nacionalidade', label: 'Nacionalidade do cliente', category: 'cliente', required: false, mask: 'none', recordTarget: { entity: 'client', column: 'nationality' } },
  { token: 'cliente.telefone', label: 'Telefone do cliente', category: 'cliente', required: false, mask: 'phone', placeholder: '(00) 00000-0000' },
  { token: 'cliente.cep', label: 'CEP do cliente', category: 'cliente', required: false, mask: 'cep', placeholder: '00000-000' },
  { token: 'processo.numero', label: 'Número do processo', category: 'processo', required: true, mask: 'cnj', placeholder: '0000000-00.0000.0.00.0000', hint: 'Padrão CNJ com dígito verificador.', recordTarget: { entity: 'process', column: 'cnj_number' } },
  { token: 'processo.cnj', label: 'Número do processo', category: 'processo', required: true, mask: 'cnj', placeholder: '0000000-00.0000.0.00.0000', recordTarget: { entity: 'process', column: 'cnj_number' } },
  { token: 'processo.comarca', label: 'Comarca', category: 'processo', required: false, mask: 'none', recordTarget: { entity: 'process', column: 'comarca' } },
  { token: 'processo.vara', label: 'Vara ou juízo', category: 'processo', required: false, mask: 'none', recordTarget: { entity: 'process', column: 'vara_or_unit' } },
  { token: 'processo.tribunal', label: 'Tribunal', category: 'processo', required: false, mask: 'none', recordTarget: { entity: 'process', column: 'court_or_organ' } },
  { token: 'advogado.nome', label: 'Nome do(a) advogado(a)', category: 'escritorio', required: true, mask: 'none' },
  { token: 'advogado.oab', label: 'Número da OAB', category: 'escritorio', required: true, mask: 'none', placeholder: 'OAB/UF 00000' },
  { token: 'escritorio.nome', label: 'Nome do escritório', category: 'escritorio', required: false, mask: 'none' },
  { token: 'escritorio.endereco', label: 'Endereço do escritório', category: 'escritorio', required: false, mask: 'none' },
  { token: 'escritorio.telefone', label: 'Telefone do escritório', category: 'escritorio', required: false, mask: 'phone', placeholder: '(00) 00000-0000' },
  { token: 'escritorio.email', label: 'E-mail do escritório', category: 'escritorio', required: false, mask: 'none' },
  { token: 'financeiro.honorarios', label: 'Valor dos honorários', category: 'financeiro', required: false, mask: 'currency', placeholder: 'R$ 0,00' },
  { token: 'data.atual', label: 'Data do documento', category: 'complementar', required: false, mask: 'date', placeholder: 'DD/MM/AAAA' },
  { token: 'data.extenso', label: 'Data por extenso', category: 'complementar', required: false, mask: 'none' },
  { token: 'cidade', label: 'Cidade de emissão', category: 'complementar', required: false, mask: 'none' },
];

const DEF_MAP = new Map(DEFS.map((d) => [d.token, d]));

function humanizeToken(token: string): string {
  const last = token.split('.').pop() ?? token;
  const words = last.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : token;
}

function guessCategory(token: string): ReviewFieldCategory {
  if (token.startsWith('cliente.') || token.startsWith('client_')) return 'cliente';
  if (token.startsWith('processo.') || token.startsWith('process_')) return 'processo';
  if (token.startsWith('escritorio.') || token.startsWith('advogado.') || token.startsWith('office_')) return 'escritorio';
  if (token.startsWith('financeiro.')) return 'financeiro';
  return 'complementar';
}

/** Definição amigável para qualquer token; variáveis desconhecidas são opcionais. */
export function getReviewFieldDef(token: string): ReviewFieldDef {
  return (
    DEF_MAP.get(token) ?? {
      token,
      label: humanizeToken(token),
      category: guessCategory(token),
      required: false,
      mask: 'none',
    }
  );
}

export function isRequiredReviewField(token: string): boolean {
  return getReviewFieldDef(token).required;
}

export function applyReviewMask(mask: ReviewFieldMask, raw: string): string {
  switch (mask) {
    case 'cpf_cnpj':
      return onlyDigits(raw).length === 0 ? '' : formatCpfOrCnpj(onlyDigits(raw).slice(0, 14));
    case 'cnj':
      return onlyDigits(raw).length === 0 ? '' : formatCnj(raw);
    case 'cep':
      return formatCep(raw);
    case 'phone': {
      const d = onlyDigits(raw).slice(0, 11);
      if (d.length <= 2) return d.length ? `(${d}` : '';
      if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
      if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
      return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    }
    case 'date': {
      const d = onlyDigits(raw).slice(0, 8);
      if (d.length <= 2) return d;
      if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
      return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
    }
    default:
      return raw;
  }
}

/** Retorna mensagem de erro em português ou null quando o valor é aceitável. Vazio não é erro aqui. */
export function validateReviewValue(token: string, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const def = getReviewFieldDef(token);
  switch (def.mask) {
    case 'cpf_cnpj': {
      const d = onlyDigits(v);
      if (d.length !== 11 && d.length !== 14) return 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).';
      if (!isValidCpfOrCnpj(d)) return d.length === 11 ? 'CPF inválido: dígitos verificadores não conferem.' : 'CNPJ inválido: dígitos verificadores não conferem.';
      return null;
    }
    case 'cnj': {
      const check = validateCnjNumber(v);
      if (!check.validFormat) return 'Número CNJ deve ter 20 dígitos (0000000-00.0000.0.00.0000).';
      if (!check.validCheckDigit) return 'Número CNJ com dígito verificador inválido.';
      return null;
    }
    case 'cep':
      return onlyDigits(v).length === 8 ? null : 'CEP deve ter 8 dígitos.';
    case 'phone': {
      const n = onlyDigits(v).length;
      return n === 10 || n === 11 ? null : 'Telefone deve ter DDD + 8 ou 9 dígitos.';
    }
    case 'date': {
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
      if (!m) return 'Use o formato DD/MM/AAAA.';
      const day = Number(m[1]);
      const month = Number(m[2]);
      const year = Number(m[3]);
      const dt = new Date(year, month - 1, day);
      if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return 'Data inexistente.';
      return null;
    }
    default:
      return v.length > 2000 ? 'Texto excessivamente longo (máximo 2.000 caracteres).' : null;
  }
}

export type ReviewFieldStatus = 'auto' | 'manual' | 'pending' | 'invalid';

export interface ReviewFieldState {
  def: ReviewFieldDef;
  /** Valor obtido dos cadastros (cliente/processo/identidade), sem edições manuais. */
  autoValue: string;
  /** Valor digitado na revisão (somente este documento, salvo opção de atualização cadastral). */
  manualValue: string;
  status: ReviewFieldStatus;
  error: string | null;
}

/**
 * Monta o estado de revisão a partir das variáveis usadas no documento.
 * A lista de campos depende apenas dos tokens do documento — nunca do que foi digitado —
 * para que os inputs não sejam desmontados durante a digitação (causa raiz do bug rc.1).
 */
export function buildReviewFieldStates(
  usedTokens: readonly string[],
  baseVariables: Record<string, string>,
  manualValues: Record<string, string>,
): ReviewFieldState[] {
  const seen = new Set<string>();
  const out: ReviewFieldState[] = [];
  for (const token of usedTokens) {
    if (seen.has(token)) continue;
    seen.add(token);
    const def = getReviewFieldDef(token);
    const autoValue = (baseVariables[token] ?? '').trim();
    const manualValue = manualValues[token] ?? '';
    const effective = manualValue.trim() || autoValue;
    const error = manualValue.trim() ? validateReviewValue(token, manualValue) : null;
    const status: ReviewFieldStatus = error
      ? 'invalid'
      : manualValue.trim()
        ? 'manual'
        : effective
          ? 'auto'
          : 'pending';
    out.push({ def, autoValue, manualValue, status, error });
  }
  const catIdx = (c: ReviewFieldCategory) => REVIEW_CATEGORY_ORDER.indexOf(c);
  return out.sort((a, b) => catIdx(a.def.category) - catIdx(b.def.category));
}

export interface ReviewSummary {
  total: number;
  auto: number;
  manual: number;
  pending: number;
  pendingRequired: number;
  pendingOptional: number;
  required: number;
  optional: number;
  invalid: number;
  ready: boolean;
}

export function summarizeReview(states: readonly ReviewFieldState[]): ReviewSummary {
  const s: ReviewSummary = {
    total: states.length,
    auto: 0,
    manual: 0,
    pending: 0,
    pendingRequired: 0,
    pendingOptional: 0,
    required: 0,
    optional: 0,
    invalid: 0,
    ready: false,
  };
  for (const st of states) {
    if (st.def.required) s.required += 1;
    else s.optional += 1;
    if (st.status === 'auto') s.auto += 1;
    if (st.status === 'manual') s.manual += 1;
    if (st.status === 'invalid') s.invalid += 1;
    if (st.status === 'pending') {
      s.pending += 1;
      if (st.def.required) s.pendingRequired += 1;
      else s.pendingOptional += 1;
    }
  }
  s.ready = s.pendingRequired === 0 && s.invalid === 0;
  return s;
}

/** Sanitiza o título para nome de arquivo previsto (sem caracteres reservados do Windows). */
export function predictGeneratedFileName(title: string, format: 'pdf' | 'pdf_print' | 'docx'): string {
  const base =
    title
      .normalize('NFC')
      // eslint-disable-next-line no-control-regex
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || 'Documento';
  return `${base}.${format === 'docx' ? 'docx' : 'pdf'}`;
}

/**
 * Memória de campos (1.5.0): só lembra dados do documento que NÃO são identificadores pessoais
 * (CPF/CNPJ/RG) nem datas — minimização LGPD. Ex.: parte contrária, vara, comarca, cidade.
 */
export function isRememberableReviewToken(token: string): boolean {
  const t = token.toLowerCase();
  if (/(^|[._])(cpf|cnpj|cpf_cnpj|rg|senha|password|token)($|[._])/.test(t)) return false;
  if (t.startsWith('data.') || t.startsWith('date')) return false;
  return true;
}
