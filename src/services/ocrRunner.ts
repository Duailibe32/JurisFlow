import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { extractDocumentText, type TextExtractionResult } from './ocrService';

export async function runOcrExtraction(
  buffer: Buffer,
  extension: string,
): Promise<TextExtractionResult> {
  const isElectronMain =
    Boolean(process.versions.electron) &&
    !process.env['VITEST'] &&
    process.env['ELECTRON_RUN_AS_NODE'] !== '1';

  if (isElectronMain) {
    const rawWorkerPath = path.join(__dirname, 'ocr.worker.js');
    const unpackedWorkerPath = rawWorkerPath.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
    const workerPath = fs.existsSync(unpackedWorkerPath) ? unpackedWorkerPath : rawWorkerPath;
    if (fs.existsSync(workerPath)) {
      try {
        const electron = await import('electron');
        if (electron.utilityProcess) {
          return await new Promise<TextExtractionResult>((resolve, reject) => {
            const child = electron.utilityProcess.fork(workerPath);
            const requestId = crypto.randomUUID();
            const timeout = setTimeout(() => {
              child.kill();
              reject(new Error('Tempo limite excedido no processamento OCR.'));
            }, 90_000);

            child.on('message', (msg: { requestId?: string; ok?: boolean; data?: TextExtractionResult; error?: string }) => {
              if (msg.requestId !== requestId) return;
              clearTimeout(timeout);
              child.kill();
              if (msg.ok && msg.data) {
                resolve(msg.data);
              } else {
                reject(new Error(msg.error ?? 'Falha no worker OCR.'));
              }
            });

            child.on('exit', (code) => {
              clearTimeout(timeout);
              if (code !== 0) {
                reject(new Error(`Worker OCR encerrou com código ${code}.`));
              }
            });

            child.postMessage({
              requestId,
              base64Buffer: buffer.toString('base64'),
              extension,
            });
          });
        }
      } catch {
        // Fallback direto se utilityProcess não puder ser iniciado
      }
    }
  }

  return extractDocumentText(buffer, extension);
}
