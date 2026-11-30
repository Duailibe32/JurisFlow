import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CheckSquare,
  Copy,
  MessageSquare,
  Plus,
  Tag,
  X,
} from 'lucide-react';
import { formatCentsToBrl, parseBrlToCents } from '@core/validators';
import type { BoardColumnDto, LabelDto } from '@shared/schemas/kanban';
import { Button } from '../../components/ui/Button';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';

function computeStageDays(stageEnteredAt: string): number {
  const entered = Date.parse(stageEnteredAt);
  if (Number.isNaN(entered)) return 0;
  return Math.max(0, Math.floor((Date.now() - entered) / 86_400_000));
}

export function CardDetailModal({
  cardId,
  columns,
  boardLabels,
  onClose,
}: {
  cardId: string;
  columns: BoardColumnDto[];
  boardLabels: LabelDto[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();

  const cardQuery = useQuery({
    queryKey: ['kanban-card', cardId],
    queryFn: () => unwrapIpc(window.jurisflow.kanban.getCard(cardId)),
  });

  const card = cardQuery.data;

  if (!card) {
    return (
      <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
        <div className="bg-[var(--bg-surface)] rounded-lg p-6 text-xs">
          Carregando cartão...
        </div>
      </div>
    );
  }

  return (
    <CardDetailEditor
      key={`${card.id}-${card.updatedAt}`}
      cardId={card.id}
      initialTitle={card.title}
      initialDescription={card.description}
      initialColumnId={card.columnId}
      initialPriority={card.priority}
      initialDueDate={card.dueDate ?? ''}
      initialNextAction={card.nextAction}
      initialValueBrl={
        card.involvedValueCents > 0 ? (card.involvedValueCents / 100).toFixed(2).replace('.', ',') : ''
      }
      initialArchived={card.isArchived}
      stageEnteredAt={card.stageEnteredAt}
      clientName={card.clientName}
      caseCode={card.caseCode}
      clientId={card.clientId}
      caseId={card.caseId}
      processId={card.processId}
      legalAreaId={card.legalAreaId}
      startDate={card.startDate}
      labels={card.labels}
      checklist={card.checklist}
      comments={card.comments}
      columns={columns}
      boardLabels={boardLabels}
      onRefresh={async () => {
        await queryClient.invalidateQueries({ queryKey: ['kanban-card', cardId] });
        await queryClient.invalidateQueries({ queryKey: ['kanban-board'] });
        await queryClient.invalidateQueries({ queryKey: ['my-day'] });
      }}
      onClose={onClose}
    />
  );
}

function CardDetailEditor(props: {
  cardId: string;
  initialTitle: string;
  initialDescription: string;
  initialColumnId: string;
  initialPriority: 'low' | 'medium' | 'high' | 'urgent';
  initialDueDate: string;
  initialNextAction: string;
  initialValueBrl: string;
  initialArchived: boolean;
  stageEnteredAt: string;
  clientName: string | null;
  caseCode: string | null;
  clientId: string | null;
  caseId: string | null;
  processId: string | null;
  legalAreaId: string | null;
  startDate: string | null;
  labels: LabelDto[];
  checklist: Array<{ id: string; title: string; isDone: boolean }>;
  comments: Array<{ id: string; userName: string; content: string; createdAt: string }>;
  columns: BoardColumnDto[];
  boardLabels: LabelDto[];
  onRefresh: () => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(props.initialTitle);
  const [description, setDescription] = useState(props.initialDescription);
  const [columnId, setColumnId] = useState(props.initialColumnId);
  const [priority, setPriority] = useState(props.initialPriority);
  const [dueDate, setDueDate] = useState(props.initialDueDate.slice(0, 10));
  const [nextAction, setNextAction] = useState(props.initialNextAction);
  const [valueBrl, setValueBrl] = useState(props.initialValueBrl);
  const [checkTitle, setCheckTitle] = useState('');
  const [commentText, setCommentText] = useState('');

  const daysInStage = computeStageDays(props.stageEnteredAt);
  const activeLabelIds = new Set(props.labels.map((l) => l.id));

  const saveFields = async (archiveOverride?: boolean) => {
    await unwrapIpc(
      window.jurisflow.kanban.updateCard({
        id: props.cardId,
        columnId,
        clientId: props.clientId,
        caseId: props.caseId,
        processId: props.processId,
        legalAreaId: props.legalAreaId,
        title: title.trim() || props.initialTitle,
        description,
        priority,
        startDate: props.startDate,
        dueDate: dueDate || null,
        involvedValueCents: Math.max(0, parseBrlToCents(valueBrl) ?? 0),
        nextAction,
        isArchived: archiveOverride ?? props.initialArchived,
      }),
    );
    await props.onRefresh();
    if (archiveOverride !== undefined) {
      props.onClose();
    }
  };

  const handleDuplicate = async () => {
    await unwrapIpc(window.jurisflow.kanban.duplicateCard(props.cardId));
    await props.onRefresh();
    props.onClose();
  };

  const handleAddChecklist = async (e: FormEvent) => {
    e.preventDefault();
    if (!checkTitle.trim()) return;
    await unwrapIpc(window.jurisflow.kanban.addChecklist(props.cardId, checkTitle.trim()));
    setCheckTitle('');
    await props.onRefresh();
  };

  const handleToggleChecklist = async (itemId: string) => {
    await unwrapIpc(window.jurisflow.kanban.toggleChecklistItem(itemId));
    await props.onRefresh();
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    await unwrapIpc(window.jurisflow.kanban.addComment(props.cardId, commentText.trim()));
    setCommentText('');
    await props.onRefresh();
  };

  const handleToggleLabel = async (labelId: string) => {
    await unwrapIpc(window.jurisflow.kanban.toggleCardLabel(props.cardId, labelId));
    await props.onRefresh();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {props.caseCode && <Badge variant="accent">{props.caseCode}</Badge>}
            {props.clientName && <Badge variant="neutral">{props.clientName}</Badge>}
            <Badge variant="neutral">Na etapa há {daysInStage} dia(s)</Badge>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-4">
            <div>
              <FieldLabel required>Título do cartão</FieldLabel>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>

            <div>
              <FieldLabel>Descrição / Notas operacionais</FieldLabel>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs"
              />
            </div>

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <CheckSquare className="h-4 w-4 text-[#168B76]" />
                Checklist do Cartão ({props.checklist.filter((c) => c.isDone).length}/
                {props.checklist.length})
              </div>
              <div className="space-y-1">
                {props.checklist.map((item) => (
                  <label
                    key={item.id}
                    className="flex items-center gap-2 text-xs py-1 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={item.isDone}
                      onChange={() => void handleToggleChecklist(item.id)}
                    />
                    <span className={item.isDone ? 'line-through text-[var(--text-secondary)]' : ''}>
                      {item.title}
                    </span>
                  </label>
                ))}
              </div>
              <form onSubmit={(e) => void handleAddChecklist(e)} className="flex gap-2">
                <Input
                  value={checkTitle}
                  onChange={(e) => setCheckTitle(e.target.value)}
                  placeholder="Novo item do checklist..."
                  className="h-8 text-xs"
                />
                <Button type="submit" size="sm" variant="outline">
                  <Plus className="h-3.5 w-3.5" />
                  Item
                </Button>
              </form>
            </div>

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <MessageSquare className="h-4 w-4 text-[var(--text-secondary)]" />
                Comentários ({props.comments.length})
              </div>
              <form onSubmit={(e) => void handleAddComment(e)} className="flex gap-2">
                <Input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Registrar observação no cartão..."
                  className="h-8 text-xs"
                />
                <Button type="submit" size="sm" variant="outline">
                  Enviar
                </Button>
              </form>
              <div className="space-y-1.5">
                {props.comments.map((cm) => (
                  <div
                    key={cm.id}
                    className="rounded bg-[var(--bg-elevated)] p-2 text-xs space-y-0.5"
                  >
                    <div className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--text-primary)]">{cm.userName}</span>
                      <span>{cm.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <div>{cm.content}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <FieldLabel>Etapa (Coluna)</FieldLabel>
              <select
                value={columnId}
                onChange={(e) => setColumnId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
              >
                {props.columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <FieldLabel>Prioridade</FieldLabel>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as typeof priority)}
                className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs"
              >
                <option value="low">Baixa</option>
                <option value="medium">Média</option>
                <option value="high">Alta</option>
                <option value="urgent">Urgente</option>
              </select>
            </div>

            <div>
              <FieldLabel>Data de vencimento</FieldLabel>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="text-xs"
              />
            </div>

            <div>
              <FieldLabel>Valor envolvido (R$)</FieldLabel>
              <Input
                value={valueBrl}
                onChange={(e) => setValueBrl(e.target.value)}
                placeholder="0,00"
                className="text-xs"
              />
              {parseBrlToCents(valueBrl) ? (
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  {formatCentsToBrl(parseBrlToCents(valueBrl) ?? 0)}
                </div>
              ) : null}
            </div>

            <div>
              <FieldLabel>Próxima ação</FieldLabel>
              <Input
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center gap-1 text-xs font-semibold">
                <Tag className="h-3.5 w-3.5" />
                Etiquetas
              </div>
              <div className="flex flex-wrap gap-1.5">
                {props.boardLabels.map((lbl) => {
                  const selected = activeLabelIds.has(lbl.id);
                  return (
                    <button
                      key={lbl.id}
                      type="button"
                      onClick={() => void handleToggleLabel(lbl.id)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
                        selected ? 'text-white border-transparent' : 'opacity-65 border-[var(--border-subtle)]'
                      }`}
                      style={selected ? { backgroundColor: lbl.colorHex } : undefined}
                    >
                      {lbl.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
              <Button className="w-full" size="sm" onClick={() => void saveFields()}>
                Salvar Alterações
              </Button>
              <Button
                className="w-full"
                size="sm"
                variant="outline"
                onClick={() => void handleDuplicate()}
              >
                <Copy className="h-3.5 w-3.5" />
                Duplicar Cartão
              </Button>
              <Button
                className="w-full"
                size="sm"
                variant="ghost"
                onClick={() => void saveFields(!props.initialArchived)}
              >
                <Archive className="h-3.5 w-3.5" />
                {props.initialArchived ? 'Desarquivar Cartão' : 'Arquivar Cartão'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
