import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderLock, RotateCcw, ShieldCheck } from 'lucide-react';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

export function VaultPage({ status }: { status: SystemStatusDto }) {
  const queryClient = useQueryClient();

  const activeDocsQuery = useQuery({
    queryKey: ['documents-list', 'vault-stats'],
    queryFn: () => unwrapIpc(window.jurisflow.documents.list({ includeTrashed: false })),
  });

  const trashedDocsQuery = useQuery({
    queryKey: ['documents-list', 'trashed'],
    queryFn: () => unwrapIpc(window.jurisflow.documents.list({ includeTrashed: true })),
  });

  const activeDocs = activeDocsQuery.data ?? [];
  const signedDocs = activeDocs.filter((d) => d.hasDigitalSignature);
  const trashedDocs = trashedDocsQuery.data ?? [];

  const handleRestore = async (docId: string) => {
    await unwrapIpc(window.jurisflow.documents.restore(docId));
    await queryClient.invalidateQueries({ queryKey: ['documents-list'] });
  };

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="flex items-center gap-2.5">
        <FolderLock className="h-5 w-5 text-[#168B76]" />
        <div>
          <h2 className="text-lg font-semibold">Cofre Digital</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Armazenamento imutável criptografado com AES-256-GCM, preservação de assinaturas e lixeira recuperável.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--text-secondary)]">Originais Protegidos</div>
            <div className="text-2xl font-semibold mt-1">{activeDocs.length}</div>
            <div className="text-[11px] text-[#168B76] mt-1 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5" />
              Cifrados com DEK 256-bit
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--text-secondary)]">Assinados Digitalmente</div>
            <div className="text-2xl font-semibold mt-1">{signedDocs.length}</div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-1">
              Preservados sem alteração in-place
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--text-secondary)]">Lixeira Recuperável</div>
            <div className="text-2xl font-semibold mt-1">{trashedDocs.length}</div>
            <div className="text-[11px] text-[var(--text-secondary)] truncate mt-1">
              Cofre: {status.vaultRootPath}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <span className="text-sm font-semibold">Lixeira Recuperável</span>
          <Badge variant="neutral">{trashedDocs.length} item(ns)</Badge>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
          {trashedDocs.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
              Nenhum documento na lixeira.
            </div>
          ) : (
            trashedDocs.map((doc) => (
              <div key={doc.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium">{doc.standardizedName}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Original: {doc.originalFilename} • SHA-256: {doc.sha256.slice(0, 12)}...
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => void handleRestore(doc.id)}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
