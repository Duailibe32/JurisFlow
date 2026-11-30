import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertPathInsideRoot,
  detectCloudSyncPath,
  sanitizeWindowsFilename,
} from '@security/pathGuard';

describe('PathGuard e Sanitização Windows', () => {
  it('bloqueia tentativas de path traversal e bytes nulos', () => {
    const root = path.resolve('C:/JurisFlowData/vault');

    const safe = assertPathInsideRoot(root, 'originals/ab/doc.enc');
    expect(safe.startsWith(root)).toBe(true);

    expect(() => assertPathInsideRoot(root, '../../Windows/System32/cmd.exe')).toThrow();
    expect(() => assertPathInsideRoot(root, 'doc.pdf\0.txt')).toThrow();
  });

  it('sanitiza caracteres inválidos, espaços finais e nomes reservados do Windows', () => {
    expect(sanitizeWindowsFilename('01 - RG: Antônio*Duailibe?.pdf  ')).toBe(
      '01 - RG Antônio Duailibe .pdf'.replace(/\s+\./, '.'),
    );
    expect(sanitizeWindowsFilename('CON.pdf')).toBe('_CON.pdf');
    expect(sanitizeWindowsFilename('NUL')).toBe('_NUL');
    expect(sanitizeWindowsFilename('arquivo...')).toBe('arquivo');
  });

  it('detecta pastas sincronizadas em nuvem (OneDrive, Dropbox, Google Drive)', () => {
    expect(
      detectCloudSyncPath('C:\\Users\\adv\\OneDrive\\Desktop\\JurisFlow').isCloudSynced,
    ).toBe(true);
    expect(detectCloudSyncPath('C:\\Users\\adv\\Dropbox\\JurisFlow').provider).toBe('Dropbox');
    expect(detectCloudSyncPath('C:\\Users\\adv\\AppData\\Local\\JurisFlowData').isCloudSynced).toBe(
      false,
    );
  });
});
