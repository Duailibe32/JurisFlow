import { sha256Hex } from './crypto';

export const AUDIT_GENESIS_HASH = '0'.repeat(64);

const SENSITIVE_KEYS = new Set([
  'password',
  'masterpassword',
  'newpassword',
  'currentpassword',
  'dek',
  'kek',
  'recoverykey',
  'token',
  'secret',
  'apikey',
  'customapikey',
  'authorization',
  'privatekey',
  'passphrase',
  'secretpayload',
  'recoverywrappeddek',
  'dpapiwrappeddekbase64',
  'passwordhash',
  'passwordsalt',
  'wrappeddek',
]);

function sanitizeValue(val: unknown): unknown {
  if (typeof val === 'string') {
    return val
      .replace(/\b(\d{2})\.\d{3}\.\d{3}\/\d{4}-(\d{2})\b/g, '$1.***.***/****-$2')
      .replace(/\b(\d{2})\d{10}(\d{2})\b/g, '$1**********$2')
      .replace(/\b(\d{3})\.?\d{3}\.?\d{3}-?(\d{2})\b/g, '$1.***.***-$2')
      .replace(/\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, '$1***@$2')
      .replace(/\b(Bearer|ApiKey)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [REDACTED]');
  }

  if (Array.isArray(val)) {
    return val.map(sanitizeValue);
  }

  if (val !== null && typeof val === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = sanitizeValue(v);
      }
    }
    return clean;
  }

  return val;
}

export function sanitizeAuditSummary(input: Record<string, unknown>): string {
  return JSON.stringify(sanitizeValue(input));
}

export interface AuditHashInput {
  id: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summaryJson: string;
  occurredAt: string;
  prevHash: string;
}

export function computeAuditEntryHash(entry: AuditHashInput): string {
  const canonical = JSON.stringify([
    entry.prevHash,
    entry.id,
    entry.userId ?? '',
    entry.action,
    entry.entityType,
    entry.entityId ?? '',
    entry.summaryJson,
    entry.occurredAt,
  ]);
  return sha256Hex(canonical);
}

export interface AuditVerifyResult {
  valid: boolean;
  checkedCount: number;
  brokenAtId?: string;
}

export function verifyAuditEntries(
  entriesAscending: Array<AuditHashInput & { entryHash: string }>,
): AuditVerifyResult {
  let expectedPrevHash = AUDIT_GENESIS_HASH;
  let checkedCount = 0;

  for (const entry of entriesAscending) {
    if (entry.prevHash !== expectedPrevHash) {
      return { valid: false, checkedCount, brokenAtId: entry.id };
    }
    const recomputed = computeAuditEntryHash(entry);
    if (recomputed !== entry.entryHash) {
      return { valid: false, checkedCount, brokenAtId: entry.id };
    }
    expectedPrevHash = entry.entryHash;
    checkedCount += 1;
  }

  return { valid: true, checkedCount };
}
