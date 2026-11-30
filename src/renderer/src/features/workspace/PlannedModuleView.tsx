import { Clock3 } from 'lucide-react';
import type { NavigationModule } from '@shared/navigation';
import { Card, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';

export function PlannedModuleView({ module }: { module: NavigationModule }) {
  return (
    <Card className="max-w-2xl">
      <CardContent className="p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-md bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)]">
              <Clock3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold">{module.label}</h2>
              <p className="text-xs text-[var(--text-secondary)]">{module.description}</p>
            </div>
          </div>
          <Badge variant="accent">Previsto na Fase {module.plannedPhase}</Badge>
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed border-t border-[var(--border-subtle)] pt-3">
          Este módulo já está estruturado na navegação e no modelo de dados do JurisFlow, e será
          implementado de forma real na <strong>Fase {module.plannedPhase}</strong> do roadmap.
          Nenhuma funcionalidade simulada é exibida nesta etapa.
        </p>
      </CardContent>
    </Card>
  );
}
