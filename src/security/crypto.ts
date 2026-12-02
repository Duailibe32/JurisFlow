import crypto from 'node:crypto';
import { AppError } from '@shared/errors';

const SCRYPT_PARAMS = {
  N: 16384,
  r: 8,
  p: 1,
} as const;

const KEY_LENGTH_BYTES = 32;
const PASSWORD_HASH_LENGTH = 64;
const GCM_IV_LENGTH = 12;
const GCM_TAG_LENGTH = 16;

export interface WrappedKeyEnvelope {
  v: 1;
  alg: 'aes-256-gcm';
  kdf: 'scrypt';
  saltHex: string;
  ivHex: string;
  tagHex: string;
  ciphertextHex: string;
}

export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function generateSaltHex(bytes = 16): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function hashPassword(password: string, saltHex?: string): {
  saltHex: string;
  hashHex: string;
} {
  const effectiveSalt = saltHex ?? generateSaltHex(16);
  const derived = crypto.scryptSync(
    password,
    Buffer.from(effectiveSalt, 'hex'),
    PASSWORD_HASH_LENGTH,
    SCRYPT_PARAMS,
  );
  return {
    saltHex: effectiveSalt,
    hashHex: derived.toString('hex'),
  };
}

export function verifyPassword(
  password: string,
  saltHex: string,
  expectedHashHex: string,
): boolean {
  const { hashHex } = hashPassword(password, saltHex);
  const actualBuf = Buffer.from(hashHex, 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function generateDek(): Buffer {
  return crypto.randomBytes(KEY_LENGTH_BYTES);
}

/**
 * Gera chave de recuperação legível (8 blocos de 4 chars hex = 128 bits mínimos ou 16 blocos = 256 bits).
 * Usa 16 bytes (128 bits = 32 hex chars) -> vamos usar 32 bytes (256 bits) em 8 grupos de 8 chars hex.
 */
export function generateRecoveryKey(): string {
  const raw = crypto.randomBytes(32).toString('hex').toUpperCase();
  const groups: string[] = [];
  for (let i = 0; i < raw.length; i += 8) {
    groups.push(raw.slice(i, i + 8));
  }
  return groups.join('-');
}

export function normalizeRecoveryKey(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase();
}

export function encryptBuffer(plaintext: Buffer, key: Buffer): Buffer {
  if (key.length !== KEY_LENGTH_BYTES) {
    throw new AppError('SECURITY_ERROR', 'Tamanho de chave criptográfica inválido.');
  }
  const iv = crypto.randomBytes(GCM_IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]);
}

export function decryptBuffer(payload: Buffer, key: Buffer): Buffer {
  if (key.length !== KEY_LENGTH_BYTES) {
    throw new AppError('SECURITY_ERROR', 'Tamanho de chave criptográfica inválido.');
  }
  if (payload.length < GCM_IV_LENGTH + GCM_TAG_LENGTH) {
    throw new AppError('SECURITY_ERROR', 'Carga criptografada corrompida ou incompleta.');
  }

  const iv = payload.subarray(0, GCM_IV_LENGTH);
  const tag = payload.subarray(GCM_IV_LENGTH, GCM_IV_LENGTH + GCM_TAG_LENGTH);
  const ciphertext = payload.subarray(GCM_IV_LENGTH + GCM_TAG_LENGTH);

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new AppError('SECURITY_ERROR', 'Falha na autenticação ou decifragem dos dados.');
  }
}

export function wrapDekWithSecret(dek: Buffer, secret: string): WrappedKeyEnvelope {
  if (dek.length !== KEY_LENGTH_BYTES) {
    throw new AppError('SECURITY_ERROR', 'DEK inválida para envelopamento.');
  }
  const saltHex = generateSaltHex(16);
  const kek = crypto.scryptSync(
    secret,
    Buffer.from(saltHex, 'hex'),
    KEY_LENGTH_BYTES,
    SCRYPT_PARAMS,
  );
  const iv = crypto.randomBytes(GCM_IV_LENGTH);
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', kek, iv);
    const ciphertext = Buffer.concat([cipher.update(dek), cipher.final()]);
    const tag = cipher.getAuthTag();

    return {
      v: 1,
      alg: 'aes-256-gcm',
      kdf: 'scrypt',
      saltHex,
      ivHex: iv.toString('hex'),
      tagHex: tag.toString('hex'),
      ciphertextHex: ciphertext.toString('hex'),
    };
  } finally {
    kek.fill(0);
  }
}

export function unwrapDekWithSecret(
  envelope: WrappedKeyEnvelope,
  secret: string,
): Buffer {
  const kek = crypto.scryptSync(
    secret,
    Buffer.from(envelope.saltHex, 'hex'),
    KEY_LENGTH_BYTES,
    SCRYPT_PARAMS,
  );
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      kek,
      Buffer.from(envelope.ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(envelope.tagHex, 'hex'));
    const dek = Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertextHex, 'hex')),
      decipher.final(),
    ]);
    if (dek.length !== KEY_LENGTH_BYTES) {
      dek.fill(0);
      throw new AppError('SECURITY_ERROR', 'Chave decifrada com tamanho inesperado.');
    }
    return dek;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError('UNAUTHORIZED', 'Credencial ou chave de recuperação inválida.');
  } finally {
    kek.fill(0);
  }
}
