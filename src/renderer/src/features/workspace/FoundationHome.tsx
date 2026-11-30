import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  FolderLock,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type { ModuleId } from '@shared/navigation';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

export function FoundationHome({
  status,
  onNavigate,
}: {
  status: SystemStatusDto;
  onNavigate: (moduleId: ModuleId) => void;
}) {
  const officeQuery = useQuery({
    queryKey: ['office'],
    queryFn: () => unwrapIpc(window.jurisflow.office.get()),
  });

  const areasQuery = useQuery({
    queryKey: ['areas'],
    queryFn: () => unwrapIpc(window.jurisflow.areas.list()),
  });

  const auditVerifyQuery = useQuery({
    queryKey: ['audit-verify'],
    queryFn: () => unwrapIpc(window.jurisflow.audit.verify()),
  });

  const activeAreas = (areasQuery.data ?? []).filter((a) => a.isActive);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            {officeQuery.data?.officeName ?? 'Escritório Jurídico'}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Responsável: {officeQuery.data?.lawyerName ?? status.currentUser?.fullName} • OAB{' '}
            {officeQuery.data
              ? `${officeQuery.data.oabNumber}/${officeQuery.data.oabUf}`
              : status.currentUser?.oabDisplay}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onNavigate('settings')}>
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Configurações do Escritório
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card>
          <CardContent className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-md bg-[#168B76]/15 text-[#168B76] flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-[var(--text-secondary)]">Cofre & Banco Cifrado</div>
              <div className="text-sm font-semibold mt-0.5">SQLCipher + AES-256-GCM</div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate mt-1">
                {status.vaultRootPath}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-md bg-[#14263D]/10 dark:bg-[#D6B47A]/15 text-[#14263D] dark:text-[#D6B47A] flex items-center justify-center shrink-0">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs text-[var(--text-secondary)]">Áreas Jurídicas Ativas</div>
              <div className="text-sm font-semibold mt-0.5">
                {activeAreas.length} área(s) habilitada(s)
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                Pronto para cadastro na Fase 2
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-md bg-[#168B76]/15 text-[#168B76] flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs text-[var(--text-secondary)]">Integridade da Auditoria</div>
              <div className="text-sm font-semibold mt-0.5">
                {auditVerifyQuery.data?.valid
                  ? `Cadeia íntegra (${auditVerifyQuery.data.checkedCount} evento(s))`
                  : 'Verificando cadeia...'}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                Bloqueio por inatividade: {status.inactivityMinutes} min
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Building2 className="h-4 w-4 text-[var(--text-secondary)]" />
              Áreas de Atuação Habilitadas
            </div>
            <Badge variant="success">Persistido no SQLite</Badge>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {activeAreas.map((area) => (
              <span
                key={area.id}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: area.colorHex }}
                />
                {area.name}
              </span>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <FolderLock className="h-4 w-4 text-[var(--text-secondary)]" />
              Estado da Fundação (Fase 1)
            </div>
            <Badge variant="accent">Fase 1 Ativa</Badge>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-[var(--text-secondary)]">
            <p>
              Esta versão implementa integralmente a infraestrutura de segurança, banco criptografado,
              autenticação, auditoria encadeada, temas e configurações do escritório.
            </p>
            <p>
              Os módulos operacionais (Clientes, Casos, Processos, Kanban estilo Trello, Triagem OCR,
              PDFs, Prazos e Backup) serão liberados progressivamente nas Fases 2 a 5 do roadmap, sem
              dados ou indicadores simulados.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
