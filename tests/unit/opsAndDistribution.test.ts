import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isScheduledBackupDue, pruneScheduledBackups } from '@services/backupService';
import { compareSemver, UpdateCheckService } from '@services/updateCheckService';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Grupo 4 — SemVer, GitHub Releases (Opt-in) e Rotação de Backups', () => {
  it('compara versões SemVer corretamente incluindo prefixo v e pré-releases', () => {
    expect(compareSemver('v1.2.0', '1.1.0')).toBe(1);
    expect(compareSemver('1.1.0', 'v1.1.0')).toBe(0);
    expect(compareSemver('1.1.9', '1.2.0')).toBe(-1);
    expect(compareSemver('2.0.0', '1.9.99')).toBe(1);
    expect(compareSemver('1.2.0', '1.2.0-beta.1')).toBe(1);
  });

  it('consulta GitHub Releases via fetch mockado e exige backup prévio obrigatório quando há nova versão', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          tag_name: 'v1.2.0',
          name: 'JurisFlow v1.2.0',
          body: '- Backup agendado com rotação\n- Gestão de equipe RBAC',
          html_url: 'https://github.com/Duailibe32/JurisFlow/releases/tag/v1.2.0',
          published_at: '2026-12-01T12:00:00Z',
          assets: [
            {
              name: 'JurisFlow-Setup-1.2.0-x64.exe',
              browser_download_url:
                'https://github.com/Duailibe32/JurisFlow/releases/download/v1.2.0/JurisFlow-Setup-1.2.0-x64.exe',
              size: 145000000,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const checker = new UpdateCheckService({ fetchImpl: mockFetch });
    const newer = await checker.checkLatestRelease('1.1.0');
    expect(newer.updateAvailable).toBe(true);
    expect(newer.latestVersion).toBe('1.2.0');
    expect(newer.requiresPreUpdateBackup).toBe(true);
    expect(newer.assetUrls).toHaveLength(1);

    const same = await checker.checkLatestRelease('1.2.0');
    expect(same.updateAvailable).toBe(false);
  });

  it('retorna erro amigável quando GitHub retorna HTTP 404', async () => {
    const mock404: typeof fetch = async () => new Response('Not Found', { status: 404 });
    const checker = new UpdateCheckService({ fetchImpl: mock404 });
    await expect(checker.checkLatestRelease('1.1.0')).rejects.toThrow(/Nenhuma release/);
  });

  it('aplica rotação mantendo as N cópias automáticas mais recentes sem remover backups manuais', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jf-rotation-'));
    tempDirs.push(dir);

    const autoFiles = [
      'jurisflow-auto-2026-12-01T08-00-00-000Z.jfbackup',
      'jurisflow-auto-2026-12-02T08-00-00-000Z.jfbackup',
      'jurisflow-auto-2026-12-03T08-00-00-000Z.jfbackup',
      'jurisflow-auto-2026-12-04T08-00-00-000Z.jfbackup',
    ];
    const manualFile = 'jurisflow-backup-2026-11-30T10-00-00-000Z.jfbackup';
    fs.writeFileSync(path.join(dir, manualFile), 'manual');

    autoFiles.forEach((name, idx) => {
      const filePath = path.join(dir, name);
      fs.writeFileSync(filePath, `auto-${idx}`);
      const t = new Date(1_700_000_000_000 + idx * 100_000);
      fs.utimesSync(filePath, t, t);
    });

    const removed = pruneScheduledBackups(dir, 2);
    expect(removed).toHaveLength(2);
    expect(fs.existsSync(path.join(dir, manualFile))).toBe(true);
    expect(fs.existsSync(path.join(dir, autoFiles[2]!))).toBe(true);
    expect(fs.existsSync(path.join(dir, autoFiles[3]!))).toBe(true);
    expect(fs.existsSync(path.join(dir, autoFiles[0]!))).toBe(false);
    expect(fs.existsSync(path.join(dir, autoFiles[1]!))).toBe(false);
  });

  it('avalia periodicidade diária e semanal do backup agendado', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    expect(
      isScheduledBackupDue(
        {
          enabled: false,
          frequency: 'daily',
          targetDir: 'C:/Backups',
          lastRunAt: null,
          lastStatus: 'never',
        },
        now,
      ),
    ).toBe(false);

    expect(
      isScheduledBackupDue(
        {
          enabled: true,
          frequency: 'daily',
          targetDir: 'C:/Backups',
          lastRunAt: '2026-12-09T20:00:00.000Z',
          lastStatus: 'success',
        },
        now,
      ),
    ).toBe(false);

    expect(
      isScheduledBackupDue(
        {
          enabled: true,
          frequency: 'daily',
          targetDir: 'C:/Backups',
          lastRunAt: '2026-12-09T10:00:00.000Z',
          lastStatus: 'success',
        },
        now,
      ),
    ).toBe(true);

    expect(
      isScheduledBackupDue(
        {
          enabled: true,
          frequency: 'weekly',
          targetDir: 'C:/Backups',
          lastRunAt: '2026-12-01T10:00:00.000Z',
          lastStatus: 'success',
        },
        now,
      ),
    ).toBe(true);
  });
});
