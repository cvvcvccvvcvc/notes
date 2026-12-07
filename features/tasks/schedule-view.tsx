import {
  ArrowUpToLine,
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronDown,
  CirclePause,
  CirclePlay,
  Clock3,
  MoreHorizontal,
  Plus,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { InlineTime } from './inline-time';
import { cardDragListeners, isCardSurface, useTaskSwipe } from '@/lib/sorting';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ProjectCategoryMenu } from '@/features/tasks/project-category-menu';
import { categoryTint } from '@/lib/project-category';
import { TaskInsertList } from '@/features/tasks/task-insert';
import { TaskQuickActions } from '@/features/tasks/task-quick-actions';
import type { AppData, Task, TaskGroup } from '@/lib/data';
import {
  dateKey,
  ruDate,
  ruMonth,
  ruShortDate,
  shiftedDay,
} from '@/lib/date-time';
import {
  monthTemplateTaskCount,
  nextMonthKey,
  templateSuggestions,
  type TemplateSuggestion,
} from '@/lib/month-template';
import { TemplateSuggestions } from '@/features/templates/template-suggestions';
import { SortableDropZone, SortableItems, SortableRoot } from '@/lib/sorting';
import {
  hasTaskTitle,
  leadingTaskTime,
  TaskTextEditor,
  TaskTextPreview,
} from '@/lib/task-text';
import { taskState } from '@/lib/task-operations';
import { RulesPanel } from '@/features/rules/rules-panel';
import type { Rule } from '@/lib/data';

export function focusTask(day: string, id?: string) {
  requestAnimationFrame(() => {
    const card = document.getElementById(id ? `task-${id}` : `add-${day}`);
    const element =
      card?.querySelector<HTMLElement>('[data-task-focus]') ?? card;
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: 'nearest' });
  });
}

function isTextEditor(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.matches('input, textarea, [contenteditable="true"]') ||
      target.closest('[contenteditable="true"]') != null)
  );
}

function selectedTaskShortcut(
  event: React.KeyboardEvent<HTMLElement>,
  actions: {
    edit: () => void;
    navigate: (direction: -1 | 1) => void;
    activate: () => void;
    discard: () => void;
    move: (direction: -1 | 1) => void;
    toggleTimer?: () => void;
  },
) {
  if ((event.target as HTMLElement).closest('[data-no-drag], [role="menu"]'))
    return false;
  if (event.nativeEvent.isComposing || event.shiftKey) return false;
  if (isTextEditor(event.target)) {
    if (
      event.metaKey &&
      (event.key === 'Backspace' || event.key === 'Delete')
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) actions.discard();
      return true;
    }
    if (
      !(
        event.key === 'Enter' &&
        ((event.metaKey && !event.altKey) || (!event.metaKey && event.altKey))
      )
    )
      return false;
  }
  if (!event.metaKey && event.altKey && event.key === 'Enter') {
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) actions.toggleTimer?.();
    return true;
  }
  if (event.altKey) return false;
  const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
  if (!event.metaKey && !vertical && event.key !== 'Enter') return false;
  if (
    event.metaKey &&
    !vertical &&
    !['Enter', 'Backspace', 'Delete'].includes(event.key)
  )
    return false;
  event.preventDefault();
  event.stopPropagation();
  if (event.repeat) return true;
  const direction = event.key === 'ArrowUp' ? -1 : 1;
  if (!event.metaKey && vertical) actions.navigate(direction);
  else if (!event.metaKey && event.key === 'Enter') actions.edit();
  else if (event.key === 'Enter') actions.activate();
  else if (vertical) actions.move(direction);
  else actions.discard();
  return true;
}

function recordCountLabel(count: number) {
  const lastTwo = count % 100;
  const last = count % 10;
  if (last === 1 && lastTwo !== 11) return 'запись';
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'записи';
  return 'записей';
}

type ScheduleProps = {
  data: AppData;
  now: number;
  todayKey: string;
  expanded: Record<string, boolean>;
  onExpandedChange: (key: string, open: boolean) => void;
  addTask: (day: string, afterId?: string | null) => string;
  updateTask: (day: string, id: string, change: (task: Task) => Task) => void;
  runTimer: (day: string, id: string) => void;
  finishTask: (day: string, id: string) => void;
  discardTask: (day: string, id: string) => void;
  moveTask: (day: string, id: string, direction: -1 | 1) => void;
  dropTask: (day: string, sourceId: string, targetId: string) => void;
  moveTaskToDay: (
    sourceDay: string,
    id: string,
    targetDay: string,
    targetId?: string,
  ) => void;
  sendTaskToBacklog: (day: string, id: string, targetGroupId: string) => void;
  takeFutureTask: (day: string, id: string) => void;
  createMonth: (month: string) => void;
  acceptSuggestion: (ruleId: string, day: string, targetDay: string) => void;
  skipSuggestion: (ruleId: string, day: string) => void;
  openTemplates: () => void;
  rules: Rule[];
  addRule: () => string;
  updateRule: (id: string, change: (rule: Rule) => Rule) => void;
  removeRule: (id: string) => void;
  moveRule: (id: string, direction: -1 | 1) => void;
  dropRule: (sourceId: string, targetId: string) => void;
};

type TaskInteractions = {
  selected: boolean;
  editing: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onStopEditing: (refocus?: boolean) => void;
  onNavigate: (direction: -1 | 1) => void;
  onMove: (direction: -1 | 1) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onToggleTimer?: () => void;
  onToggleImportance: () => void;
  onSetTime: () => void;
  timeEditing: boolean;
  onCloseTime: () => void;
  onAddBelow: () => void;
  onSendToBacklog: (targetGroupId: string) => void;
  onActivate: () => void;
  onFinish: () => void;
  onDiscard: () => void;
};

function AutoCompleteItem({
  task,
  onToggle,
}: {
  task: Task;
  onToggle: () => void;
}) {
  return (
    <DropdownMenuItem disabled={!hasTaskTitle(task.text)} onClick={onToggle}>
      <CalendarCheck2 aria-hidden="true" />
      {task.autoComplete ? 'Выключить автозавершение' : 'Завершать в конце дня'}
    </DropdownMenuItem>
  );
}

function ImportanceItem({
  task,
  onToggle,
}: {
  task: Task;
  onToggle: () => void;
}) {
  return (
    <DropdownMenuItem disabled={!hasTaskTitle(task.text)} onClick={onToggle}>
      {task.important ? 'Снять выделение' : 'Выделить дело'}
    </DropdownMenuItem>
  );
}

function ProjectDestinationMenu({
  groups,
  disabled,
  onSelect,
}: {
  groups: TaskGroup[];
  disabled: boolean;
  onSelect: (groupId: string) => void;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={disabled || groups.length === 0}>
        Перенести в проект
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="task-menu">
        {groups.map((group) => (
          <DropdownMenuItem key={group.id} onClick={() => onSelect(group.id)}>
            {group.title}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export function ScheduleView(props: ScheduleProps) {
  const { data, now, todayKey, addTask } = props;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const previousEditingId = useRef<string | null>(null);
  const [timeEditingId, setTimeEditingId] = useState<string | null>(null);
  const today = new Date(now);
  const todayTasks = data.schedule[todayKey] ?? [];
  useEffect(() => {
    const previous = previousEditingId.current;
    previousEditingId.current = editingId;
    if (!previous || previous === editingId) return;
    for (const [day, tasks] of Object.entries(data.schedule)) {
      const task = tasks.find((candidate) => candidate.id === previous);
      if (task && !hasTaskTitle(task.text)) {
        props.discardTask(day, previous);
        break;
      }
    }
  }, [editingId, data.schedule, props]);
  const futureMonths = (() => {
    const months: Record<string, Date[]> = {};
    const monthEnd = dateKey(
      new Date(today.getFullYear(), today.getMonth() + 1, 0),
    );
    const end = Object.keys(data.schedule).reduce(
      (last, day) => (day > last ? day : last),
      monthEnd,
    );
    const date = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + 1,
    );
    while (dateKey(date) <= end) {
      const month = dateKey(date).slice(0, 7);
      (months[month] ??= []).push(new Date(date));
      date.setDate(date.getDate() + 1);
    }
    return months;
  })();
  const suggestionsByDay = new Map<string, TemplateSuggestion[]>();
  for (const suggestion of templateSuggestions(data, [
    todayKey,
    ...Object.values(futureMonths).flat().map(dateKey),
  ])) {
    const entries = suggestionsByDay.get(suggestion.day) ?? [];
    entries.push(suggestion);
    suggestionsByDay.set(suggestion.day, entries);
  }
  const suggestionsFor = (day: string) => (
    <TemplateSuggestions
      projects={data.backlog ?? []}
      suggestions={suggestionsByDay.get(day) ?? []}
      onAccept={props.acceptSuggestion}
      onSkip={props.skipSuggestion}
    />
  );
  const nextMonth = nextMonthKey(data, todayKey);
  const nextMonthDate = new Date(`${nextMonth}-01T12:00:00`);
  const templateRules = data.monthPlanning?.rules ?? [];
  const hasFilledTemplate = templateRules.some((rule) => rule.text.trim());
  const generatedTaskCount = monthTemplateTaskCount(data, nextMonth);

  function materializeNextMonth() {
    props.createMonth(nextMonth);
    props.onExpandedChange(nextMonth, true);
    requestAnimationFrame(() => {
      const element = document.querySelector<HTMLDetailsElement>(
        `[data-month="${nextMonth}"]`,
      );
      if (!element) return;
      element.scrollIntoView({ block: 'start' });
    });
  }

  function renderFutureDays(dates: Date[]) {
    return dates.map((date) => {
      const day = dateKey(date);
      const tasks = data.schedule[day] ?? [];
      return (
        <div
          className={`future-day ${tasks.length ? 'has-tasks' : ''}`}
          key={day}
        >
          <div className="future-date">{ruShortDate.format(date)}</div>
          <SortableDropZone
            id={`schedule-day:${day}`}
            className="future-tasks insertable-list"
          >
            <SortableItems items={tasks.map((task) => task.id)}>
              <TaskInsertList
                tasks={tasks}
                editingId={editingId}
                emptyId={`add-${day}`}
                emptyLabel="Добавить дело"
                onInsert={(afterId) => addAndEdit(day, afterId)}
                renderTask={(task) => (
                  <FutureTaskRow
                    key={task.id}
                    {...props}
                    task={task}
                    day={day}
                    {...interactionsFor(day, task.id)}
                    onActivate={() => {
                      selectAfterRemoval(day, task.id);
                      props.takeFutureTask(day, task.id);
                    }}
                  />
                )}
              />
            </SortableItems>
            {suggestionsFor(day)}
          </SortableDropZone>
        </div>
      );
    });
  }

  function selectTask(day: string, id: string) {
    setSelectedId(id);
    setEditingId(null);
    focusTask(day, id);
  }

  function markSelected(id: string) {
    setSelectedId(id);
    setEditingId((current) => (current === id ? current : null));
  }

  function editTask(day: string, id: string) {
    setSelectedId(id);
    setEditingId(id);
  }

  function tasksInNavigationOrder() {
    return Object.keys(data.schedule)
      .sort()
      .filter((candidate) => candidate >= todayKey)
      .flatMap((candidate) =>
        (data.schedule[candidate] ?? []).map((task) => ({
          day: candidate,
          id: task.id,
        })),
      );
  }

  function selectRelative(day: string, id: string, direction: -1 | 1) {
    const entries = tasksInNavigationOrder();
    const index = entries.findIndex((entry) => entry.id === id);
    const target = entries[index + direction];
    if (target) selectTask(target.day, target.id);
  }

  function selectAfterRemoval(day: string, id: string) {
    const entries = tasksInNavigationOrder();
    const index = entries.findIndex((entry) => entry.id === id);
    const target = entries[index + 1] ?? entries[index - 1];
    setEditingId(null);
    setSelectedId(target?.id ?? null);
    focusTask(target?.day ?? day, target?.id);
  }

  function addAndEdit(day: string, afterId?: string | null) {
    const id = addTask(day, afterId);
    setSelectedId(id);
    setEditingId(id);
  }

  function moveSelectedVertically(day: string, id: string, direction: -1 | 1) {
    const tasks = data.schedule[day] ?? [];
    const index = tasks.findIndex((task) => task.id === id);
    if (index < 0) return;
    const staysInDay =
      index + direction >= 0 && index + direction < tasks.length;
    const targetDay = staysInDay ? day : shiftedDay(day, direction);
    if (targetDay < todayKey) return;
    props.moveTask(day, id, direction);
    setSelectedId(id);
    setEditingId(null);
    focusTask(targetDay, id);
  }

  function taskDay(id: string) {
    return Object.entries(data.schedule).find(([, tasks]) =>
      tasks.some((task) => task.id === id),
    )?.[0];
  }

  function dropAcrossSchedule(sourceId: string, targetId: string) {
    if (sourceId.startsWith('rule:') || targetId.startsWith('rule:')) {
      if (sourceId.startsWith('rule:') && targetId.startsWith('rule:'))
        props.dropRule(sourceId.slice(5), targetId.slice(5));
      return;
    }
    const sourceDay = taskDay(sourceId);
    const targetDay = targetId.startsWith('schedule-day:')
      ? targetId.slice('schedule-day:'.length)
      : taskDay(targetId);
    if (!sourceDay || !targetDay || targetDay < todayKey) return;
    if (sourceDay === targetDay) {
      const target = targetId.startsWith('schedule-day:')
        ? data.schedule[sourceDay]?.at(-1)?.id
        : targetId;
      if (target && target !== sourceId)
        props.dropTask(sourceDay, sourceId, target);
      return;
    }
    props.moveTaskToDay(
      sourceDay,
      sourceId,
      targetDay,
      targetId.startsWith('schedule-day:') ? undefined : targetId,
    );
    setSelectedId(sourceId);
    setEditingId(null);
  }

  const interactionsFor = (day: string, id: string) => {
    const tasks = data.schedule[day] ?? [];
    const index = tasks.findIndex((task) => task.id === id);
    const task = tasks[index];
    return {
      selected: selectedId === id,
      editing: editingId === id,
      onSelect: () => markSelected(id),
      onEdit: () => editTask(day, id),
      onStopEditing: (refocus = false) => {
        if (!task || !hasTaskTitle(task.text)) {
          selectAfterRemoval(day, id);
          props.discardTask(day, id);
          return;
        }
        setEditingId(null);
        if (refocus) focusTask(day, id);
      },
      onNavigate: (direction: -1 | 1) => selectRelative(day, id, direction),
      onMove: (direction: -1 | 1) => moveSelectedVertically(day, id, direction),
      canMoveUp: !(day === todayKey && index === 0),
      canMoveDown: true,
      onToggleTimer:
        day === todayKey ? () => props.runTimer(day, id) : undefined,
      onToggleImportance: () =>
        props.updateTask(day, id, (current) => ({
          ...current,
          important: current.important ? undefined : true,
        })),
      onSetTime: () => setTimeEditingId(id),
      timeEditing: timeEditingId === id,
      onCloseTime: () => setTimeEditingId(null),
      onAddBelow: () => addAndEdit(day, id),
      onSendToBacklog: (targetGroupId: string) => {
        selectAfterRemoval(day, id);
        props.sendTaskToBacklog(day, id, targetGroupId);
      },
      onDiscard: () => {
        selectAfterRemoval(day, id);
        props.discardTask(day, id);
      },
      onFinish: () => {
        selectAfterRemoval(day, id);
        props.finishTask(day, id);
      },
    };
  };

  return (
    <SortableRoot onDrop={dropAcrossSchedule}>
      <div
        className="schedule-page"
        onKeyDownCapture={(event) => {
          if (
            event.key !== 'Enter' ||
            !event.shiftKey ||
            event.metaKey ||
            event.altKey ||
            event.ctrlKey ||
            event.nativeEvent.isComposing ||
            (event.target as HTMLElement).closest(
              '[data-no-drag], [data-task-insert]',
            )
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          if (event.repeat) return;
          const day = selectedId ? (taskDay(selectedId) ?? todayKey) : todayKey;
          addAndEdit(day, selectedId ?? undefined);
        }}
        onPointerDownCapture={(event) => {
          if (
            !(event.target as HTMLElement).closest(
              '[data-task-card], [data-task-insert]',
            )
          ) {
            setSelectedId(null);
            setEditingId(null);
            const active = document.activeElement;
            if (
              active instanceof HTMLElement &&
              active.closest('[data-task-card]')
            )
              active.blur();
          }
        }}
      >
        <div className="page-heading schedule-heading">
          <div>
            <h1>{ruDate.format(today)}</h1>
          </div>
        </div>
        <RulesPanel
          projects={data.backlog ?? []}
          rules={props.rules}
          addRule={props.addRule}
          updateRule={props.updateRule}
          removeRule={props.removeRule}
          moveRule={props.moveRule}
        />
        <section className="today-section">
          <SortableDropZone
            id={`schedule-day:${todayKey}`}
            className="task-list today-timeline insertable-list"
          >
            <SortableItems items={todayTasks.map((task) => task.id)}>
              <TaskInsertList
                tasks={todayTasks}
                editingId={editingId}
                emptyId={`add-${todayKey}`}
                emptyLabel="Написать первое дело"
                onInsert={(afterId) => addAndEdit(todayKey, afterId)}
                renderTask={(task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    day={todayKey}
                    {...interactionsFor(todayKey, task.id)}
                    onActivate={() => {
                      selectAfterRemoval(todayKey, task.id);
                      props.finishTask(todayKey, task.id);
                    }}
                    {...props}
                  />
                )}
              />
            </SortableItems>
            {suggestionsFor(todayKey)}
          </SortableDropZone>
        </section>

        <details
          className="future-section"
          open={props.expanded.future}
          onToggle={(event) => {
            const open = event.currentTarget.open;
            if (open !== props.expanded.future)
              props.onExpandedChange('future', open);
          }}
        >
          <summary className="future-toggle">
            Следующие дни <ChevronDown aria-hidden="true" />
          </summary>
          <div className="future-content">
            {Object.entries(futureMonths).map(([month, dates]) =>
              month === todayKey.slice(0, 7) ? (
                <div key={month}>{renderFutureDays(dates)}</div>
              ) : (
                <details
                  className="schedule-month"
                  key={month}
                  data-month={month}
                  open={props.expanded[month] ?? false}
                  onToggle={(event) => {
                    const open = event.currentTarget.open;
                    if (open !== (props.expanded[month] ?? false))
                      props.onExpandedChange(month, open);
                  }}
                >
                  <summary className="month-heading">
                    <span>{ruMonth.format(dates[0])}</span>
                    <span>{dates[0].getFullYear()}</span>
                  </summary>
                  {renderFutureDays(dates)}
                </details>
              ),
            )}
            <div className="month-end">
              <div>
                <strong>
                  {ruMonth.format(nextMonthDate)} {nextMonthDate.getFullYear()}
                </strong>
                <span>
                  {hasFilledTemplate
                    ? `${generatedTaskCount} ${recordCountLabel(generatedTaskCount)} в подсказках шаблона`
                    : 'Сначала добавь постоянные записи'}
                </span>
              </div>
              <Button
                variant="outline"
                onClick={
                  hasFilledTemplate ? materializeNextMonth : props.openTemplates
                }
              >
                <CalendarDays />
                {hasFilledTemplate ? 'Создать месяц' : 'Настроить шаблон'}
              </Button>
            </div>
          </div>
        </details>
      </div>
    </SortableRoot>
  );
}

function FutureTaskRow({
  data,
  task,
  day,
  selected,
  editing,
  onSelect,
  onEdit,
  onStopEditing,
  onNavigate,
  onMove,
  canMoveUp,
  canMoveDown,
  onToggleImportance,
  onSetTime,
  timeEditing,
  onCloseTime,
  onAddBelow,
  onSendToBacklog,
  onActivate,
  onFinish,
  onDiscard,
  updateTask,
}: ScheduleProps & {
  task: Task;
  day: string;
} & TaskInteractions) {
  const hasName = hasTaskTitle(task.text);
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: task.id, disabled: !hasName });
  const swipe = useTaskSwipe(
    onFinish,
    onDiscard,
    editing || !hasName || isDragging,
  );
  function handleShortcut(event: React.KeyboardEvent<HTMLElement>) {
    return selectedTaskShortcut(event, {
      edit: onEdit,
      navigate: onNavigate,
      activate: hasName ? onActivate : () => {},
      discard: onDiscard,
      move: hasName ? onMove : () => {},
    });
  }
  return (
    <article
      ref={setNodeRef}
      id={`task-${task.id}`}
      data-task-card
      data-important={task.important || undefined}
      {...cardDragListeners(listeners, editing)}
      {...swipe}
      onKeyDownCapture={handleShortcut}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        backgroundColor: categoryTint(task, data.backlog ?? []),
      }}
      className={`future-task ${selected ? 'selected' : ''} ${editing ? 'editing' : ''} ${isDragging ? 'dragging' : ''}`}
      onFocusCapture={onSelect}
      onPointerDownCapture={(event) => {
        onSelect();
        if (isCardSurface(event.target)) {
          const card = event.currentTarget;
          requestAnimationFrame(() =>
            card.querySelector<HTMLElement>('[data-task-focus]')?.focus(),
          );
        }
      }}
    >
      <InlineTime
        className={`planned-time-badge ${!task.plannedStart && !timeEditing ? 'unset-time' : ''}`}
        value={task.plannedStart}
        label="Плановое начало"
        placeholder=""
        open={timeEditing}
        onClose={onCloseTime}
        onChange={(plannedStart) =>
          updateTask(day, task.id, (current) => {
            const { plannedStart: _old, ...rest } = current;
            return plannedStart ? { ...rest, plannedStart } : rest;
          })
        }
      />
      <div className="future-task-body">
        {editing ? (
          <TaskTextEditor
            text={task.text}
            ariaLabel={`Дело на ${ruShortDate.format(new Date(`${day}T12:00:00`))}`}
            onDone={onStopEditing}
            onDiscard={onDiscard}
            onShortcut={handleShortcut}
            onChange={(text) =>
              updateTask(day, task.id, (current) => {
                const parsed = leadingTaskTime(text);
                return {
                  ...current,
                  text: parsed?.text ?? text,
                  plannedStart: parsed?.plannedStart ?? current.plannedStart,
                };
              })
            }
          />
        ) : (
          <button data-task-focus className="future-task-text" onClick={onEdit}>
            {task.important && <span className="sr-only">Важное дело. </span>}
            <TaskTextPreview text={task.text} revealDescription={selected} />
          </button>
        )}
      </div>
      <Button
        className="future-take"
        variant="ghost"
        size="icon"
        title="Перенести в Сегодня · ⌘↵"
        aria-label="В работу сегодня"
        disabled={!hasName}
        onClick={onActivate}
      >
        <ArrowUpToLine />
      </Button>
      <ProjectCategoryMenu
        projects={data.backlog ?? []}
        projectId={task.projectId}
        disabled={!hasName}
        onChange={(projectId) =>
          updateTask(day, task.id, (current) => ({ ...current, projectId }))
        }
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          className="more-button"
          aria-label="Действия с делом"
          render={<button type="button" aria-label="Действия с делом" />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="task-menu" align="end" sideOffset={8}>
          <DropdownMenuItem onClick={onAddBelow}>
            <Plus />
            Создать ниже
            <DropdownMenuShortcut>⇧↵</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!canMoveUp} onClick={() => onMove(-1)}>
            Переместить вверх
            <DropdownMenuShortcut>⌘↑</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!canMoveDown} onClick={() => onMove(1)}>
            Переместить вниз
            <DropdownMenuShortcut>⌘↓</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasName} onClick={onActivate}>
            <ArrowUpToLine /> Перенести в Сегодня
            <DropdownMenuShortcut>⌘↵</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onSetTime}>
            <Clock3 />
            {task.plannedStart
              ? `Начало: ${task.plannedStart}`
              : 'Назначить время'}
          </DropdownMenuItem>
          <ImportanceItem task={task} onToggle={onToggleImportance} />
          <AutoCompleteItem
            task={task}
            onToggle={() =>
              updateTask(day, task.id, (current) => ({
                ...current,
                autoComplete: !current.autoComplete,
              }))
            }
          />
          <ProjectDestinationMenu
            groups={data.backlog ?? []}
            disabled={!hasName}
            onSelect={onSendToBacklog}
          />
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={onDiscard}>
            Убрать без истории<DropdownMenuShortcut>⌘⌫</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </article>
  );
}

function TaskRow({
  data,
  task,
  day,
  updateTask,
  runTimer,
  selected,
  editing,
  onSelect,
  onEdit,
  onStopEditing,
  onNavigate,
  onMove,
  canMoveUp,
  canMoveDown,
  onToggleTimer,
  onToggleImportance,
  onSetTime,
  timeEditing,
  onCloseTime,
  onAddBelow,
  onSendToBacklog,
  onActivate,
  onFinish,
  onDiscard,
}: ScheduleProps & {
  task: Task;
  day: string;
} & TaskInteractions) {
  const hasName = hasTaskTitle(task.text);
  const state = taskState(task);
  const timerLabel =
    state === 'idle' ? 'Начать' : state === 'running' ? 'Пауза' : 'Продолжить';
  const TimerIcon = state === 'running' ? CirclePause : CirclePlay;
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: task.id, disabled: !hasName });
  const swipe = useTaskSwipe(
    onFinish,
    onDiscard,
    editing || !hasName || isDragging,
  );

  function handleShortcut(event: React.KeyboardEvent<HTMLElement>) {
    return selectedTaskShortcut(event, {
      edit: onEdit,
      navigate: onNavigate,
      activate: hasName ? onActivate : () => {},
      discard: onDiscard,
      move: hasName ? onMove : () => {},
      toggleTimer: hasName ? onToggleTimer : undefined,
    });
  }

  return (
    <article
      ref={setNodeRef}
      id={`task-${task.id}`}
      data-task-card
      data-important={task.important || undefined}
      {...cardDragListeners(listeners, editing)}
      {...swipe}
      onKeyDownCapture={handleShortcut}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        backgroundColor: categoryTint(task, data.backlog ?? []),
      }}
      className={`task-row ${selected ? 'selected' : ''} ${editing ? 'editing' : ''} ${state === 'running' ? 'running' : ''} ${isDragging ? 'dragging' : ''}`}
      onFocusCapture={onSelect}
      onPointerDownCapture={(event) => {
        onSelect();
        if (isCardSurface(event.target)) {
          const card = event.currentTarget;
          requestAnimationFrame(() =>
            card.querySelector<HTMLElement>('[data-task-focus]')?.focus(),
          );
        }
      }}
    >
      <InlineTime
        className={`timeline-time ${!task.plannedStart && !timeEditing ? 'unset-time' : ''}`}
        value={task.plannedStart}
        label="Плановое начало"
        placeholder=""
        open={timeEditing}
        onClose={onCloseTime}
        onChange={(plannedStart) =>
          updateTask(day, task.id, (current) => {
            const { plannedStart: _old, ...rest } = current;
            return plannedStart ? { ...rest, plannedStart } : rest;
          })
        }
      />
      <div className="task-body">
        {editing ? (
          <TaskTextEditor
            text={task.text}
            ariaLabel="Название дела"
            onDone={onStopEditing}
            onDiscard={onDiscard}
            onShortcut={handleShortcut}
            onChange={(text) =>
              updateTask(day, task.id, (current) => {
                const parsed = leadingTaskTime(text);
                return {
                  ...current,
                  text: parsed?.text ?? text,
                  plannedStart: parsed?.plannedStart ?? current.plannedStart,
                };
              })
            }
          />
        ) : (
          <button
            data-task-focus
            className="task-text task-text-display"
            onClick={onEdit}
          >
            {task.important && <span className="sr-only">Важное дело. </span>}
            <TaskTextPreview text={task.text} revealDescription={selected} />
          </button>
        )}
      </div>
      <div className="task-actions">
        <TaskQuickActions
          disabled={!hasName}
          onFinish={onActivate}
          onDiscard={onDiscard}
        />
        <ProjectCategoryMenu
          projects={data.backlog ?? []}
          projectId={task.projectId}
          disabled={!hasName}
          onChange={(projectId) =>
            updateTask(day, task.id, (current) => ({ ...current, projectId }))
          }
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            className="more-button"
            aria-label="Другие действия"
            render={<button type="button" aria-label="Другие действия" />}
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="task-menu" align="end" sideOffset={8}>
            <DropdownMenuItem
              className="task-menu-action"
              disabled={!hasName}
              onClick={() => {
                onSelect();
                runTimer(day, task.id);
              }}
            >
              <TimerIcon />
              {timerLabel}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="task-menu-action"
              disabled={!hasName}
              onClick={onActivate}
            >
              <Check />
              Завершить
            </DropdownMenuItem>
            <DropdownMenuSeparator className="task-menu-action-separator" />
            <DropdownMenuItem onClick={onAddBelow}>
              <Plus />
              Создать ниже
              <DropdownMenuShortcut>⇧↵</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!canMoveUp} onClick={() => onMove(-1)}>
              Переместить вверх
              <DropdownMenuShortcut>⌘↑</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canMoveDown} onClick={() => onMove(1)}>
              Переместить вниз
              <DropdownMenuShortcut>⌘↓</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onSetTime}>
              <Clock3 />
              {task.plannedStart
                ? `Начало: ${task.plannedStart}`
                : 'Назначить время'}
            </DropdownMenuItem>
            <ImportanceItem task={task} onToggle={onToggleImportance} />
            <AutoCompleteItem
              task={task}
              onToggle={() =>
                updateTask(day, task.id, (current) => ({
                  ...current,
                  autoComplete: !current.autoComplete,
                }))
              }
            />
            <ProjectDestinationMenu
              groups={data.backlog ?? []}
              disabled={!hasName}
              onSelect={onSendToBacklog}
            />
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDiscard}>
              Убрать без истории
              <DropdownMenuShortcut>⌘⌫</DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </article>
  );
}
