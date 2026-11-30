import { describe, expect, it } from 'vitest';
import {
  decryptBuffer,
  encryptBuffer,
  generateDek,
  generateRecoveryKey,
  hashPassword,
  normalizeRecoveryKey,
  unwrapDekWithSecret,
  verifyPassword,
  wrapDekWithSecret,
} from '@security/crypto';

describe('Criptografia e Derivação de Chaves', () => {
  it('deriva hash scrypt com salt único e valida senha em tempo constante', () => {
    const first = hashPassword('SenhaForte#2026');
    const second = hashPassword('SenhaForte#2026');

    expect(first.saltHex).not.toBe(second.saltHex);
    expect(first.hashHex).not.toBe(second.hashHex);
    expect(verifyPassword('SenhaForte#2026', first.saltHex, first.hashHex)).toBe(true);
    expect(verifyPassword('SenhaErrada#2026', first.saltHex, first.hashHex)).toBe(false);
  });

  it('cifra e decifra buffers via AES-256-GCM detectando adulteração', () => {
    const key = generateDek();
    const plaintext = Buffer.from('Conteúdo jurídico sigiloso — teste sintético', 'utf8');
    const encrypted = encryptBuffer(plaintext, key);

    expect(encrypted.equals(plaintext)).toBe(false);
    const decrypted = decryptBuffer(encrypted, key);
    expect(decrypted.toString('utf8')).toBe(plaintext.toString('utf8'));

    // Adulterar 1 byte do ciphertext deve falhar na autenticação GCM
    const tampered = Buffer.from(encrypted);
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 0xff;
    expect(() => decryptBuffer(tampered, key)).toThrow();
  });

  it('envelopa e desempacota a DEK com senha ou Kit de Recuperação Offline', () => {
    const dek = generateDek();
    const recovery = generateRecoveryKey();
    const normalized = normalizeRecoveryKey(recovery);

    const wrappedPass = wrapDekWithSecret(dek, 'MinhaSenhaSegura!');
    const wrappedRec = wrapDekWithSecret(dek, normalized);

    expect(unwrapDekWithSecret(wrappedPass, 'MinhaSenhaSegura!').equals(dek)).toBe(true);
    expect(unwrapDekWithSecret(wrappedRec, normalized).equals(dek)).toBe(true);
    expect(() => unwrapDekWithSecret(wrappedPass, 'SenhaIncorreta')).toThrow();
  });
});
