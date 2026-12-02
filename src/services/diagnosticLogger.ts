import fs from 'node:fs';
import path from 'node:path';
import { sanitizeAuditSummary } from '@security/audit';

export type DiagnosticLevel = 'info' | 'warn' | 'error' | 'fatal';

const MAX_LOG_FILE_BYTES = 2 * 1024 * 1024; // 2 MB por arquivo
const MAX_ROTATED_FILES = 5;

export class DiagnosticLogger {
  private logDir: string;
  private readonly appVersion: string;

  public constructor(initialLogDir: string, appVersion: string) {
    this.logDir = initialLogDir;
    this.appVersion = appVersion;
  }

  public setLogDir(dir: string): void {
    if (dir.trim()) {
      this.logDir = dir;
    }
  }

  public getLogFilePath(): string {
    return path.join(this.logDir, 'jurisflow.log');
  }

  public info(event: string, details: Record<string, unknown> = {}): void {
    this.write('info', event, details);
  }

  public warn(event: string, details: Record<string, unknown> = {}): void {
    this.write('warn', event, details);
  }

  public error(event: string, details: Record<string, unknown> = {}): void {
    this.write('error', event, details);
  }

  public fatal(event: string, details: Record<string, unknown> = {}): void {
    this.write('fatal', event, details);
  }

  private rotateIfNeeded(logPath: string): void {
    try {
      if (!fs.existsSync(logPath)) return;
      const stat = fs.statSync(logPath);
      if (stat.size < MAX_LOG_FILE_BYTES) return;

      for (let i = MAX_ROTATED_FILES - 1; i >= 1; i -= 1) {
        const src = `${logPath}.${i}`;
        const dst = `${logPath}.${i + 1}`;
        if (fs.existsSync(src)) {
          if (i + 1 > MAX_ROTATED_FILES) {
            fs.unlinkSync(src);
          } else {
            fs.renameSync(src, dst);
          }
        }
      }
      fs.renameSync(logPath, `${logPath}.1`);
    } catch {
      // Falha na rotação de log não deve derrubar o aplicativo
    }
  }

  private write(level: DiagnosticLevel, event: string, details: Record<string, unknown>): void {
    try {
      fs.mkdirSync(this.logDir, { recursive: true });
      const logPath = this.getLogFilePath();
      this.rotateIfNeeded(logPath);

      const safeSummaryJson = sanitizeAuditSummary(details);
      const entry = JSON.stringify({
        ts: new Date().toISOString(),
        level,
        version: this.appVersion,
        event,
        details: JSON.parse(safeSummaryJson) as Record<string, unknown>,
      });
      fs.appendFileSync(logPath, `${entry}\n`, 'utf8');
    } catch {
      // Logger diagnóstico nunca pode causar cascata de exceções fatais
    }
  }
}
