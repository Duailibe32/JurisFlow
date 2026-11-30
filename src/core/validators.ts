export function onlyDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function normalizeNameForSearch(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isValidCpf(raw: string): boolean {
  const digits = onlyDigits(raw);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) {
    return false;
  }

  let sum1 = 0;
  for (let i = 0; i < 9; i += 1) {
    sum1 += Number(digits[i]) * (10 - i);
  }
  const d1 = ((sum1 * 10) % 11) % 10;
  if (d1 !== Number(digits[9])) {
    return false;
  }

  let sum2 = 0;
  for (let i = 0; i < 10; i += 1) {
    sum2 += Number(digits[i]) * (11 - i);
  }
  const d2 = ((sum2 * 10) % 11) % 10;
  return d2 === Number(digits[10]);
}

export function isValidCnpj(raw: string): boolean {
  const digits = onlyDigits(raw);
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) {
    return false;
  }

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  let sum1 = 0;
  for (let i = 0; i < 12; i += 1) {
    sum1 += Number(digits[i]) * (weights1[i] ?? 0);
  }
  const rem1 = sum1 % 11;
  const d1 = rem1 < 2 ? 0 : 11 - rem1;
  if (d1 !== Number(digits[12])) {
    return false;
  }

  let sum2 = 0;
  for (let i = 0; i < 13; i += 1) {
    sum2 += Number(digits[i]) * (weights2[i] ?? 0);
  }
  const rem2 = sum2 % 11;
  const d2 = rem2 < 2 ? 0 : 11 - rem2;
  return d2 === Number(digits[13]);
}

export function isValidCpfOrCnpj(raw: string): boolean {
  const digits = onlyDigits(raw);
  if (digits.length === 11) return isValidCpf(digits);
  if (digits.length === 14) return isValidCnpj(digits);
  return false;
}

export function formatCpf(raw: string): string {
  const d = onlyDigits(raw).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

export function formatCnpj(raw: string): string {
  const d = onlyDigits(raw).slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12, 14)}`;
}

export function formatCpfOrCnpj(raw: string): string {
  const d = onlyDigits(raw);
  if (d.length <= 11) return formatCpf(d);
  return formatCnpj(d);
}

export function formatCep(raw: string): string {
  const d = onlyDigits(raw).slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

export function formatCnj(raw: string): string {
  const d = onlyDigits(raw).slice(0, 20);
  if (d.length <= 7) return d;
  if (d.length <= 9) return `${d.slice(0, 7)}-${d.slice(7)}`;
  if (d.length <= 13) return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9)}`;
  if (d.length <= 14) return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13)}`;
  if (d.length <= 16) {
    return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14)}`;
  }
  return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16, 20)}`;
}

/**
 * Valida formato padrão CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO) e opcionalmente dígito verificador (Resolução CNJ 65/2008).
 */
export function validateCnjNumber(raw: string): {
  validFormat: boolean;
  validCheckDigit: boolean;
  normalized: string;
} {
  const d = onlyDigits(raw);
  if (d.length !== 20) {
    return { validFormat: false, validCheckDigit: false, normalized: formatCnj(raw) };
  }

  const nnnnnnn = d.slice(0, 7);
  const dd = d.slice(7, 9);
  const aaaa = d.slice(9, 13);
  const j = d.slice(13, 14);
  const tr = d.slice(14, 16);
  const oooo = d.slice(16, 20);

  const reordered = `${nnnnnnn}${aaaa}${j}${tr}${oooo}${dd}`;
  let mod = 0n;
  for (let i = 0; i < reordered.length; i += 6) {
    const chunk = reordered.slice(i, i + 6);
    mod = BigInt(`${mod.toString()}${chunk}`) % 97n;
  }

  return {
    validFormat: true,
    validCheckDigit: mod === 1n,
    normalized: formatCnj(d),
  };
}

export function parseBrlToCents(raw: string): number | null {
  const trimmed = raw.replace(/[R$\s]/g, '').trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (trimmed.includes(',')) {
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else {
    const parts = trimmed.split('.');
    if (parts.length > 2 || (parts[1] && parts[1].length === 3)) {
      normalized = trimmed.replace(/\./g, '');
    }
  }

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [intPart = '0', decPart = ''] = unsigned.split('.');
  const cents = Number(intPart) * 100 + Number(decPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

export function formatCentsToBrl(cents: number): string {
  const value = cents / 100;
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}
