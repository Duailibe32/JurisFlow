import { useEffect, useState } from 'react';
import { unwrapIpc } from '../../lib/ipc';

const cache = new Map<string, string>();

export function invalidateAssetPreviewCache(assetId?: string) {
  if (assetId) cache.delete(assetId);
  else cache.clear();
}

export function useStudioAssetUrl(assetId: string | null | undefined): string | null {
  const [loaded, setLoaded] = useState<{ assetId: string; url: string } | null>(null);

  useEffect(() => {
    if (!assetId || cache.has(assetId)) return;
    let active = true;
    void unwrapIpc(window.jurisflow.studio.getAssetDataUrl(assetId))
      .then((res) => {
        if (!active) return;
        if (res.mimeType.startsWith('image/')) {
          cache.set(assetId, res.dataUrl);
          setLoaded({ assetId, url: res.dataUrl });
        }
      })
      .catch(() => {
        // sem preview disponível
      });
    return () => {
      active = false;
    };
  }, [assetId]);

  if (!assetId) return null;
  const cached = cache.get(assetId);
  if (cached) return cached;
  return loaded?.assetId === assetId ? loaded.url : null;
}
