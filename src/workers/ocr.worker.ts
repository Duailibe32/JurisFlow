import { extractDocumentText } from '../services/ocrService';

interface OcrWorkerRequest {
  requestId: string;
  base64Buffer: string;
  extension: string;
}

const parentPort = (process as unknown as {
  parentPort?: {
    on: (ev: 'message', cb: (msg: { data: OcrWorkerRequest }) => void) => void;
    postMessage: (data: unknown) => void;
  };
}).parentPort;

if (parentPort) {
  parentPort.on('message', async (event) => {
    const { requestId, base64Buffer, extension } = event.data;
    try {
      const buf = Buffer.from(base64Buffer, 'base64');
      const result = await extractDocumentText(buf, extension);
      parentPort.postMessage({ requestId, ok: true, data: result });
    } catch (err) {
      parentPort.postMessage({
        requestId,
        ok: false,
        error: err instanceof Error ? err.message : 'Erro no worker OCR',
      });
    }
  });
}
