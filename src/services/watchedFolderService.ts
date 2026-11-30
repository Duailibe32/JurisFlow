import fs from 'node:fs';
import path from 'node:path';
import { SUPPORTED_EXTENSIONS } from './vaultService';

export class WatchedFolderService {
  private watcher: fs.FSWatcher | null = null;
  private watchedPath: string | null = null;
  private pendingFiles = new Set<string>();
  private debounceTimer: NodeJS.Timeout | null = null;

  public getWatchedPath(): string | null {
    return this.watchedPath;
  }

  public start(
    folderPath: string,
    onFilesReady: (filePaths: string[]) => Promise<void> | void,
  ): void {
    this.stop();
    if (!fs.existsSync(folderPath)) {
      fs.mkdirSync(folderPath, { recursive: true });
    }
    this.watchedPath = folderPath;

    this.watcher = fs.watch(folderPath, (_eventType, filename) => {
      if (!filename) return;
      const fullPath = path.join(folderPath, filename.toString());
      const ext = path.extname(fullPath).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(ext)) return;
      if (!fs.existsSync(fullPath)) return;

      this.pendingFiles.add(fullPath);
      if (this.debounceTimer) clearTimeout(this.debounceTimer);
      this.debounceTimer = setTimeout(() => {
        const batch = Array.from(this.pendingFiles);
        this.pendingFiles.clear();
        if (batch.length > 0) {
          void onFilesReady(batch);
        }
      }, 1500);
    });
  }

  public stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    this.watchedPath = null;
    this.pendingFiles.clear();
  }
}
