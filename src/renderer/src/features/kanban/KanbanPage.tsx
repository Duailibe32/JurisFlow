import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  CalendarDays,
  CheckSquare,
  Kanban,
  LayoutList,
  MessageSquare,
  Plus,
  Search,
  Table2,
  X,
} from 'lucide-react';
import type { BoardColumnDto, CardDto } from '@shared/schemas/kanban';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { FieldLabel, Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { unwrapIpc } from '../../lib/ipc';
import { CardDetailModal } from './CardDetailModal';

type ViewMode = 'kanban' | 'table' | 'list' | 'calendar';

const PRIORITY_LABELS: Record<CardDto['priority'], string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  urgent: 'Urgente',
};

function SortableKanbanCard({
  card,
  onOpen,
}: {
  card: CardDto;
  onOpen: (cardId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { type: 'card', columnId: card.columnId },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(card.id)}
      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1.5 shadow-2xs hover:border-[#D6B47A] cursor-grab active:cursor-grabbing"
    >
      {card.labels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {card.labels.map((lbl) => (
            <span
              key={lbl.id}
              className="px-1.5 py-0.5 rounded text-[10px] font-medium text-white"
              style={{ backgroundColor: lbl.colorHex }}
            >
              {lbl.name}
            </span>
          ))}
        </div>
      )}

      <div className="text-xs font-semibold leading-snug">{card.title}</div>

      {(card.clientName || card.legalAreaName) && (
        <div className="text-[11px] text-[var(--text-secondary)] truncate">
          {[card.clientName, card.legalAreaName].filter(Boolean).join(' • ')}
        </div>
      )}

      <div className="flex items-center justify-between pt-1 text-[10px] text-[var(--text-secondary)]">
        <div className="flex items-center gap-2">
          {card.dueDate && (
            <span className="font-mono text-[#B45309] dark:text-[#F59E0B]">
              {card.dueDate.slice(0, 10).split('-').reverse().join('/')}
            </span>
          )}
          {card.checklistTotal > 0 && (
            <span className="inline-flex items-center gap-0.5">
              <CheckSquare className="h-3 w-3" />
              {card.checklistDone}/{card.checklistTotal}
            </span>
          )}
          {card.commentsCount > 0 && (
            <span className="inline-flex items-center gap-0.5">
              <MessageSquare className="h-3 w-3" />
              {card.commentsCount}
            </span>
          )}
        </div>
        <Badge
          variant={
            card.priority === 'urgent' || card.priority === 'high' ? 'danger' : 'neutral'
          }
          className="text-[9px] px-1.5 py-0"
        >
          {PRIORITY_LABELS[card.priority] ?? card.priority}
        </Badge>
      </div>
    </div>
  );
}

function DroppableKanbanColumn({
  column,
  cards,
  onAddCard,
  onOpenCard,
}: {
  column: BoardColumnDto;
  cards: CardDto[];
  onAddCard: (columnId: string, title: string) => Promise<void>;
  onOpenCard: (cardId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `col:${column.id}`,
    data: { type: 'column', columnId: column.id },
  });
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await onAddCard(column.id, newTitle.trim());
    setNewTitle('');
    setAdding(false);
  };

  return (
    <div
      ref={setNodeRef}
      className={`w-72 shrink-0 rounded-lg border flex flex-col max-h-full transition-colors ${
        isOver
          ? 'border-[#D6B47A] bg-[var(--bg-elevated)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/75'
      }`}
    >
      <div className="px-3 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-2.5 w-2.5 rounded-full shrink-0"
            style={{ backgroundColor: column.colorHex }}
          />
          <span className="text-xs font-semibold truncate">{column.name}</span>
        </div>
        <Badge variant="neutral">{cards.length}</Badge>
      </div>

      <div className="p-2 space-y-2 overflow-y-auto flex-1 min-h-24">
        <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <SortableKanbanCard key={card.id} card={card} onOpen={onOpenCard} />
          ))}
        </SortableContext>
      </div>

      <div className="p-2 border-t border-[var(--border-subtle)]">
        {adding ? (
          <form onSubmit={(e) => void handleQuickAdd(e)} className="space-y-1.5">
            <Input
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Título do cartão..."
              className="h-8 text-xs"
            />
            <div className="flex gap-1.5">
              <Button type="submit" size="sm" className="flex-1">
                Adicionar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="w-full flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar cartão
          </button>
        )}
      </div>
    </div>
  );
}

export function KanbanPage() {
  const queryClient = useQueryClient();
  const [selectedBoardId, setSelectedBoardId] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('kanban');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [newBoardOpen, setNewBoardOpen] = useState(false);
  const [newBoardName, setNewBoardName] = useState('');
  const [newBoardAreaId, setNewBoardAreaId] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const boardsQuery = useQuery({
    queryKey: ['kanban-boards'],
    queryFn: () => unwrapIpc(window.jurisflow.kanban.listBoards()),
  });

  const areasQuery = useQuery({
    queryKey: ['areas'],
    queryFn: () => unwrapIpc(window.jurisflow.areas.list()),
  });

  const effectiveBoardId = selectedBoardId || boardsQuery.data?.[0]?.id || '';

  const boardDataQuery = useQuery({
    queryKey: ['kanban-board', effectiveBoardId, includeArchived],
    enabled: Boolean(effectiveBoardId),
    queryFn: () => unwrapIpc(window.jurisflow.kanban.getBoard(effectiveBoardId, includeArchived)),
  });

  const boardData = boardDataQuery.data;

  const filteredCards = useMemo(() => {
    const cards = boardData?.cards ?? [];
    const q = search.trim().toLowerCase();
    return cards.filter((c) => {
      if (priorityFilter !== 'all' && c.priority !== priorityFilter) return false;
      if (q) {
        const hit =
          c.title.toLowerCase().includes(q) ||
          (c.clientName?.toLowerCase().includes(q) ?? false) ||
          (c.caseCode?.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });
  }, [boardData?.cards, search, priorityFilter]);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || !boardData) return;

    const activeCardId = String(active.id);
    const overId = String(over.id);
    const sourceCard = boardData.cards.find((c) => c.id === activeCardId);
    if (!sourceCard) return;

    let targetColumnId = sourceCard.columnId;
    let targetPosition = 0;

    if (overId.startsWith('col:')) {
      targetColumnId = overId.slice(4);
      targetPosition = boardData.cards.filter((c) => c.columnId === targetColumnId).length;
    } else {
      const targetCard = boardData.cards.find((c) => c.id === overId);
      if (targetCard) {
        targetColumnId = targetCard.columnId;
        targetPosition = targetCard.position;
      }
    }

    if (sourceCard.columnId === targetColumnId && sourceCard.id === overId) {
      return;
    }

    await unwrapIpc(
      window.jurisflow.kanban.moveCard({
        cardId: activeCardId,
        targetColumnId,
        targetPosition,
      }),
    );
    await queryClient.invalidateQueries({ queryKey: ['kanban-board'] });
  };

  const handleQuickAddCard = async (columnId: string, title: string) => {
    if (!boardData) return;
    await unwrapIpc(
      window.jurisflow.kanban.createCard({
        boardId: boardData.board.id,
        columnId,
        title,
      }),
    );
    await queryClient.invalidateQueries({ queryKey: ['kanban-board'] });
  };

  const handleCreateBoard = async (e: FormEvent) => {
    e.preventDefault();
    if (!newBoardName.trim()) return;
    const created = await unwrapIpc(
      window.jurisflow.kanban.createBoard({
        name: newBoardName.trim(),
        legalAreaId: newBoardAreaId || null,
        useDefaultStages: true,
      }),
    );
    setNewBoardName('');
    setNewBoardOpen(false);
    setSelectedBoardId(created.id);
    await queryClient.invalidateQueries({ queryKey: ['kanban-boards'] });
  };

  const columnMap = useMemo(() => {
    return new Map((boardData?.columns ?? []).map((c) => [c.id, c]));
  }, [boardData?.columns]);

  return (
    <div className="h-full flex flex-col space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={effectiveBoardId}
            onChange={(e) => setSelectedBoardId(e.target.value)}
            className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm font-semibold"
          >
            {(boardsQuery.data ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.cardsCount})
              </option>
            ))}
          </select>
          <Button size="sm" variant="outline" onClick={() => setNewBoardOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Novo Quadro
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'kanban', label: 'Kanban', icon: Kanban },
              { id: 'table', label: 'Tabela', icon: Table2 },
              { id: 'list', label: 'Lista', icon: LayoutList },
              { id: 'calendar', label: 'Calendário', icon: CalendarDays },
            ] as const
          ).map((v) => {
            const Icon = v.icon;
            return (
              <Button
                key={v.id}
                size="sm"
                variant={viewMode === v.id ? 'primary' : 'outline'}
                onClick={() => setViewMode(v.id)}
              >
                <Icon className="h-3.5 w-3.5" />
                {v.label}
              </Button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <div className="relative flex-1 min-w-52 max-w-sm">
          <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-[var(--text-secondary)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar cartões por título, cliente ou caso..."
            className="pl-8"
          />
        </div>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs"
        >
          <option value="all">Todas as prioridades</option>
          <option value="urgent">Urgente</option>
          <option value="high">Alta</option>
          <option value="medium">Média</option>
          <option value="low">Baixa</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer ml-2">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
          />
          Mostrar arquivados
        </label>
      </div>

      {!boardData ? (
        <div className="text-xs text-[var(--text-secondary)]">Carregando quadro...</div>
      ) : viewMode === 'kanban' ? (
        <div className="flex-1 min-h-0 overflow-x-auto pb-2">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragEnd={(e) => void handleDragEnd(e)}
          >
            <div className="flex gap-3 h-full items-start">
              {boardData.columns.map((col) => (
                <DroppableKanbanColumn
                  key={col.id}
                  column={col}
                  cards={filteredCards.filter((c) => c.columnId === col.id)}
                  onAddCard={handleQuickAddCard}
                  onOpenCard={setOpenCardId}
                />
              ))}
            </div>
          </DndContext>
        </div>
      ) : viewMode === 'table' ? (
        <Card className="overflow-auto">
          <CardContent className="p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-2.5">Cartão</th>
                  <th className="px-4 py-2.5">Etapa</th>
                  <th className="px-4 py-2.5">Cliente / Área</th>
                  <th className="px-4 py-2.5">Prioridade</th>
                  <th className="px-4 py-2.5">Vencimento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredCards.map((c) => (
                  <tr
                    key={c.id}
                    className="hover:bg-[var(--bg-elevated)]/40 cursor-pointer"
                    onClick={() => setOpenCardId(c.id)}
                  >
                    <td className="px-4 py-2.5 font-medium">{c.title}</td>
                    <td className="px-4 py-2.5">{columnMap.get(c.columnId)?.name ?? '—'}</td>
                    <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                      {[c.clientName, c.legalAreaName].filter(Boolean).join(' • ') || '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant="neutral">{PRIORITY_LABELS[c.priority] ?? c.priority}</Badge>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {c.dueDate ? c.dueDate.slice(0, 10) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : viewMode === 'list' ? (
        <div className="space-y-2 overflow-y-auto">
          {boardData.columns.map((col) => {
            const colCards = filteredCards.filter((c) => c.columnId === col.id);
            if (colCards.length === 0) return null;
            return (
              <Card key={col.id}>
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{col.name}</span>
                    <Badge variant="neutral">{colCards.length}</Badge>
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {colCards.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => setOpenCardId(c.id)}
                        className="py-2 flex items-center justify-between text-xs cursor-pointer hover:underline"
                      >
                        <span>{c.title}</span>
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          {c.clientName ?? ''} {c.dueDate ? `• ${c.dueDate.slice(0, 10)}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-y-auto">
          <CardContent className="p-4 space-y-2">
            <div className="text-xs font-semibold">
              Cartões com Data de Vencimento ({filteredCards.filter((c) => c.dueDate).length})
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {filteredCards
                .filter((c) => c.dueDate)
                .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
                .map((c) => (
                  <div
                    key={c.id}
                    onClick={() => setOpenCardId(c.id)}
                    className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-[var(--bg-elevated)]/40 px-2 rounded"
                  >
                    <div>
                      <span className="font-mono font-semibold mr-2">
                        {c.dueDate?.slice(0, 10).split('-').reverse().join('/')}
                      </span>
                      <span className="font-medium">{c.title}</span>
                    </div>
                    <Badge variant="accent">{columnMap.get(c.columnId)?.name}</Badge>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>
      )}

      {openCardId && boardData && (
        <CardDetailModal
          cardId={openCardId}
          columns={boardData.columns}
          boardLabels={boardData.labels}
          onClose={() => setOpenCardId(null)}
        />
      )}

      {newBoardOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Novo Quadro Kanban</h3>
              <button
                type="button"
                onClick={() => setNewBoardOpen(false)}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateBoard(e)} className="space-y-3">
              <div>
                <FieldLabel required>Nome do quadro</FieldLabel>
                <Input
                  value={newBoardName}
                  onChange={(e) => setNewBoardName(e.target.value)}
                  placeholder="Ex.: Direito Previdenciário"
                />
              </div>
              <div>
                <FieldLabel>Área Jurídica (opcional)</FieldLabel>
                <select
                  value={newBoardAreaId}
                  onChange={(e) => setNewBoardAreaId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="">Quadro geral</option>
                  {(areasQuery.data ?? [])
                    .filter((a) => a.isActive)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setNewBoardOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit">Criar Quadro</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
