import { cardDragListeners, isCardSurface, useTaskSwipe } from '@/lib/sorting';
import { ArrowUpToLine, Check, MoreHorizontal, Plus, X } from 'lucide-react';
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ProjectCategoryMenu } from '@/features/tasks/project-category-menu';
import { ProjectHuePicker } from '@/features/tasks/project-hue-picker';
import { categoryTint, projectTint } from '@/lib/project-category';
import { TaskInsertList } from '@/features/tasks/task-insert';
import { TaskQuickActions } from '@/features/tasks/task-quick-actions';
import { mobileLayoutMatches } from '@/hooks/use-mobile-layout';
import type { Task, TaskGroup } from '@/lib/data';
import { SortableDropZone, SortableItems, SortableRoot } from '@/lib/sorting';
import {
  hasTaskTitle,
  splitTaskText,
  TaskTextEditor,
  TaskTextPreview,
} from '@/lib/task-text';

const PROJECT_DND_PREFIX = 'backlog-project:';
const PROJECT_PREVIEW_TASK_LIMIT = 2;

function ProjectBody({
  dialog,
  children,
}: {
  dialog: boolean;
  children: ReactNode;
}) {
  return dialog ? (
    <div className="project-dialog-body">{children}</div>
  ) : (
    children
  );
}
const projectDndId = (id: string) => `${PROJECT_DND_PREFIX}${id}`;
const loadMarkdownEditor = () =>
  import('@/components/markdown-editor').then((module) => ({
    default: module.MarkdownEditor,
  }));
const MarkdownEditor = lazy(loadMarkdownEditor);

function isTextEditor(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.matches('input, textarea, [contenteditable="true"]') ||
      target.closest('[contenteditable="true"]') != null)
  );
}

type BacklogProps = {
  groups: TaskGroup[];
  addGroup: () => string;
  addTask: (groupId: string, afterId?: string | null) => string;
  renameGroup: (id: string, title: string) => void;
  setGroupContent: (id: string, content: string) => void;
  setGroupHue: (id: string, hue?: number) => void;
  removeGroup: (id: string) => void;
  moveGroup: (id: string, direction: -1 | 1) => void;
  moveGroupTo: (sourceId: string, targetId: string) => void;
  updateTask: (
    groupId: string,
    id: string,
    change: (task: Task) => Task,
  ) => void;
  moveTask: (
    sourceGroupId: string,
    id: string,
    targetGroupId: string,
    targetId?: string,
  ) => void;
  moveTaskVertically: (groupId: string, id: string, direction: -1 | 1) => void;
  discardTask: (groupId: string, id: string) => void;
  finishTask: (groupId: string, id: string) => void;
  takeTask: (groupId: string, id: string) => void;
};

function focusBacklogTask(id?: string) {
  requestAnimationFrame(() => {
    const card = id ? document.getElementById(`backlog-task-${id}`) : undefined;
    const element =
      card?.querySelector<HTMLElement>('[data-task-focus]') ?? card;
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: 'nearest' });
  });
}

function focusBacklogGroup(id: string) {
  requestAnimationFrame(() => {
    const group = document.getElementById(`backlog-group-${id}`);
    group
      ?.querySelector<HTMLElement>('[data-project-select]')
      ?.focus({ preventScroll: true });
    group?.scrollIntoView({ block: 'nearest' });
  });
}

function backlogShortcut(
  event: React.KeyboardEvent<HTMLElement>,
  actions: {
    edit: () => void;
    navigate: (direction: -1 | 1) => void;
    move: (direction: -1 | 1) => void;
    finish: () => void;
    discard: () => void;
  },
) {
  if ((event.target as HTMLElement).closest('[data-no-drag], [role="menu"]'))
    return false;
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
    if (!(event.metaKey && event.key === 'Enter')) return false;
  }
  if (
    event.nativeEvent.isComposing ||
    event.shiftKey ||
    event.altKey ||
    (!event.metaKey &&
      !['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) ||
    (event.metaKey &&
      !['ArrowUp', 'ArrowDown', 'Enter', 'Backspace', 'Delete'].includes(
        event.key,
      ))
  )
    return false;
  event.preventDefault();
  event.stopPropagation();
  if (event.repeat) return true;
  if (!event.metaKey && event.key === 'Enter') actions.edit();
  else if (!event.metaKey) actions.navigate(event.key === 'ArrowUp' ? -1 : 1);
  else if (event.key === 'ArrowUp' || event.key === 'ArrowDown')
    actions.move(event.key === 'ArrowUp' ? -1 : 1);
  else if (event.key === 'Enter') actions.finish();
  else actions.discard();
  return true;
}

export function BacklogView(props: BacklogProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const previousEditingId = useRef<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [editingGroupKey, setEditingGroupKey] = useState<string | null>(null);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const entries = props.groups.flatMap((group) =>
    group.tasks.map((task) => ({ groupId: group.id, id: task.id })),
  );
  useEffect(() => {
    const previous = previousEditingId.current;
    previousEditingId.current = editingId;
    if (!previous || previous === editingId) return;
    for (const group of props.groups) {
      const task = group.tasks.find((candidate) => candidate.id === previous);
      if (task && !hasTaskTitle(task.text)) {
        props.discardTask(group.id, previous);
        break;
      }
    }
  }, [editingId, props]);
  const projects = props.groups;
  const openGroup = props.groups.find((group) => group.id === openGroupId);

  function select(id: string) {
    setSelectedGroupId(null);
    setSelectedId(id);
    setEditingId((current) => (current === id ? current : null));
  }

  function selectRelative(id: string, direction: -1 | 1) {
    const index = entries.findIndex((entry) => entry.id === id);
    const target = entries[index + direction];
    if (!target) return;
    const targetGroup = props.groups.find(
      (group) => group.id === target.groupId,
    );
    if (
      targetGroup &&
      targetGroup.tasks.findIndex((task) => task.id === target.id) >=
        PROJECT_PREVIEW_TASK_LIMIT &&
      openGroupId !== target.groupId
    )
      openProject(target.groupId);
    select(target.id);
    focusBacklogTask(target.id);
  }

  function selectAfterRemoval(id: string) {
    const index = entries.findIndex((entry) => entry.id === id);
    const target = entries[index + 1] ?? entries[index - 1];
    setSelectedId(target?.id ?? null);
    setEditingId(null);
    focusBacklogTask(target?.id);
  }

  function groupForTask(id: string) {
    return props.groups.find((group) =>
      group.tasks.some((task) => task.id === id),
    )?.id;
  }

  function dropTask(sourceId: string, targetId: string) {
    const sourceGroup = groupForTask(sourceId);
    const targetGroup = targetId.startsWith('backlog-group:')
      ? targetId.slice('backlog-group:'.length)
      : groupForTask(targetId);
    if (!sourceGroup || !targetGroup) return;
    props.moveTask(
      sourceGroup,
      sourceId,
      targetGroup,
      targetId.startsWith('backlog-group:')
        ? sourceGroup === targetGroup
          ? props.groups.find((group) => group.id === targetGroup)?.tasks.at(-1)
              ?.id
          : undefined
        : targetId,
    );
    select(sourceId);
  }

  function dropItem(sourceId: string, targetId: string) {
    if (sourceId.startsWith(PROJECT_DND_PREFIX)) {
      if (!targetId.startsWith(PROJECT_DND_PREFIX)) return;
      props.moveGroupTo(
        sourceId.slice(PROJECT_DND_PREFIX.length),
        targetId.slice(PROJECT_DND_PREFIX.length),
      );
      return;
    }
    dropTask(sourceId, targetId);
  }

  function addGroup() {
    const id = props.addGroup();
    if (mobileLayoutMatches()) {
      openProject(id);
      setEditingGroupKey(`dialog:${id}`);
    } else {
      setSelectedGroupId(id);
      setEditingGroupKey(`card:${id}`);
    }
  }

  function addTask(groupId: string, afterId?: string | null) {
    const id = props.addTask(groupId, afterId);
    setOpenGroupId(groupId);
    setSelectedGroupId(null);
    setSelectedId(id);
    setEditingId(id);
  }

  function moveGroup(id: string, direction: -1 | 1) {
    props.moveGroup(id, direction);
    setSelectedGroupId(id);
    focusBacklogGroup(id);
  }

  function openProject(id: string) {
    void loadMarkdownEditor();
    setSelectedGroupId(id);
    setSelectedId(null);
    setEditingId(null);
    setOpenGroupId(id);
  }

  function renderProject(
    group: TaskGroup,
    groupIndex: number,
    location: 'card' | 'dialog',
  ) {
    const locationKey = `${location}:${group.id}`;
    const titleEditing = editingGroupKey === locationKey;
    const contentVisible = location !== 'card' || openGroupId !== group.id;
    const visibleTasks =
      location === 'card'
        ? group.tasks.slice(0, PROJECT_PREVIEW_TASK_LIMIT)
        : group.tasks;
    const hiddenTaskCount = group.tasks.length - visibleTasks.length;

    return (
      <>
        <header className="backlog-group-heading">
          <ProjectTitle
            id={`backlog-group-title-${location}-${group.id}`}
            title={group.title}
            editing={titleEditing}
            location={location}
            onStartEditing={() => {
              setSelectedGroupId(group.id);
              setEditingGroupKey(locationKey);
            }}
            onStopEditing={() => setEditingGroupKey(null)}
            onChange={(title) => props.renameGroup(group.id, title)}
          />
          {location === 'dialog' && (
            <button
              className="project-open"
              type="button"
              aria-label="Закрыть проект"
              onClick={() => setOpenGroupId(null)}
            >
              <X />
            </button>
          )}
          <ProjectHuePicker
            project={group}
            onChange={(hue) => props.setGroupHue(group.id, hue)}
          />
          <ProjectMenu
            groupIndex={groupIndex}
            groupCount={props.groups.length}
            onMove={(direction) => moveGroup(group.id, direction)}
            onRemove={() => props.removeGroup(group.id)}
          />
        </header>
        <ProjectBody dialog={location === 'dialog'}>
          {contentVisible && (
            <>
              <SortableDropZone
                id={`backlog-group:${group.id}`}
                className={`backlog-list${location === 'dialog' ? ' insertable-list' : ''}`}
                kind="task-zone"
              >
                <SortableItems items={visibleTasks.map((task) => task.id)}>
                  <TaskInsertList
                    tasks={visibleTasks}
                    editingId={editingId}
                    enabled={location === 'dialog'}
                    emptyLabel="Добавить первое дело"
                    onInsert={(afterId) => addTask(group.id, afterId)}
                    renderTask={(task, index) => (
                      <BacklogTaskRow
                        key={task.id}
                        task={task}
                        project={group}
                        projects={projects}
                        selected={selectedId === task.id}
                        editing={editingId === task.id}
                        onSelect={() => select(task.id)}
                        onEdit={() => {
                          setSelectedId(task.id);
                          setEditingId(task.id);
                        }}
                        onStopEditing={(refocus = false) => {
                          if (!hasTaskTitle(task.text)) {
                            selectAfterRemoval(task.id);
                            props.discardTask(group.id, task.id);
                            return;
                          }
                          setEditingId(null);
                          if (refocus) focusBacklogTask(task.id);
                        }}
                        onNavigate={(direction) =>
                          selectRelative(task.id, direction)
                        }
                        onMove={(direction) => {
                          props.moveTaskVertically(
                            group.id,
                            task.id,
                            direction,
                          );
                          if (
                            location === 'card' &&
                            direction === 1 &&
                            index === PROJECT_PREVIEW_TASK_LIMIT - 1 &&
                            group.tasks.length > PROJECT_PREVIEW_TASK_LIMIT
                          )
                            openProject(group.id);
                          focusBacklogTask(task.id);
                        }}
                        canMoveUp={index > 0 || groupIndex > 0}
                        canMoveDown={
                          index < group.tasks.length - 1 ||
                          groupIndex < props.groups.length - 1
                        }
                        onUpdate={(change) =>
                          props.updateTask(group.id, task.id, change)
                        }
                        onAddBelow={() => addTask(group.id, task.id)}
                        onTake={() => {
                          selectAfterRemoval(task.id);
                          props.takeTask(group.id, task.id);
                        }}
                        onDiscard={() => {
                          selectAfterRemoval(task.id);
                          props.discardTask(group.id, task.id);
                        }}
                        onFinish={() => {
                          selectAfterRemoval(task.id);
                          props.finishTask(group.id, task.id);
                        }}
                      />
                    )}
                  />
                </SortableItems>
              </SortableDropZone>
              {location === 'card' && hiddenTaskCount > 0 && (
                <button
                  type="button"
                  className="project-more-tasks"
                  aria-label={`Открыть проект ${group.title}; скрыто дел: ${hiddenTaskCount}`}
                  onClick={() => openProject(group.id)}
                >
                  Ещё {hiddenTaskCount}
                </button>
              )}
              {location === 'dialog' && (
                <ProjectInformation
                  group={group}
                  editorId={`project-info-input-${location}-${group.id}`}
                  onChange={(content) =>
                    props.setGroupContent(group.id, content)
                  }
                />
              )}
              {location === 'card' && group.content?.trim() && (
                <p className="project-info-preview">
                  {projectInfoPreview(group.content)}
                </p>
              )}
            </>
          )}
          {location !== 'dialog' && <MobileProjectPreview group={group} />}
        </ProjectBody>
      </>
    );
  }

  return (
    <div
      className="backlog-page"
      onPointerDownCapture={(event) => {
        const target = event.target as HTMLElement;
        if (!target.closest('[data-task-card], [data-task-insert]')) {
          setSelectedId(null);
          setEditingId(null);
          const active = document.activeElement;
          if (
            active instanceof HTMLElement &&
            active.closest('[data-task-card]')
          )
            active.blur();
        }
        if (!target.closest('[data-project-group]')) setSelectedGroupId(null);
      }}
    >
      <div className="page-heading backlog-heading">
        <h1>Проекты</h1>
      </div>
      <SortableRoot onDrop={dropItem}>
        <SortableItems
          items={projects.map((group) => projectDndId(group.id))}
          grid
        >
          <div className="backlog-groups">
            {projects.map((group) => (
              <SortableProject
                key={group.id}
                group={group}
                dragDisabled={false}
                selected={selectedGroupId === group.id}
                onSelect={() => {
                  setSelectedGroupId(group.id);
                  setSelectedId(null);
                  setEditingId(null);
                }}
                onOpen={() => openProject(group.id)}
                onEditTitle={() => {
                  setSelectedGroupId(group.id);
                  setEditingGroupKey(`card:${group.id}`);
                }}
                onAddTask={() => addTask(group.id)}
                onMove={(direction) => moveGroup(group.id, direction)}
              >
                {renderProject(
                  group,
                  props.groups.findIndex(
                    (candidate) => candidate.id === group.id,
                  ),
                  'card',
                )}
              </SortableProject>
            ))}
          </div>
        </SortableItems>
        <Button
          className="backlog-add-group-bottom"
          variant="outline"
          onClick={addGroup}
        >
          <Plus /> Добавить проект
        </Button>

        <Dialog
          open={Boolean(openGroup)}
          onOpenChange={(open) => {
            if (!open) setOpenGroupId(null);
          }}
        >
          {openGroup && (
            <DialogContent
              className="project-dialog"
              style={{ backgroundColor: projectTint(openGroup) }}
              showCloseButton={false}
              finalFocus={() =>
                document
                  .getElementById(`backlog-group-${openGroup.id}`)
                  ?.querySelector<HTMLElement>('[data-project-select]') ?? null
              }
            >
              <DialogTitle className="sr-only">
                {openGroup.title || 'Проект'}
              </DialogTitle>
              {renderProject(
                openGroup,
                props.groups.findIndex(
                  (candidate) => candidate.id === openGroup.id,
                ),
                'dialog',
              )}
            </DialogContent>
          )}
        </Dialog>
      </SortableRoot>
    </div>
  );
}

function SortableProject({
  group,
  dragDisabled,
  selected,
  onSelect,
  onOpen,
  onEditTitle,
  onAddTask,
  onMove,
  children,
}: {
  group: TaskGroup;
  dragDisabled: boolean;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
  onEditTitle: () => void;
  onAddTask: () => void;
  onMove: (direction: -1 | 1) => void;
  children: ReactNode;
}) {
  const {
    setNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: projectDndId(group.id),
    disabled: dragDisabled,
    data: { kind: 'project' },
  });
  const draggedRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (isDragging) draggedRef.current = true;
  }, [isDragging]);

  return (
    <section
      ref={setNodeRef}
      id={`backlog-group-${group.id}`}
      data-project-group
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        backgroundColor: projectTint(group),
      }}
      className={`backlog-group ${selected ? 'selected' : ''} ${isDragging ? 'dragging' : ''}`}
    >
      <button
        type="button"
        className="project-select-surface"
        data-project-select
        {...attributes}
        {...listeners}
        aria-label={
          dragDisabled
            ? `Открыть проект ${group.title}`
            : `Открыть или переместить проект ${group.title}`
        }
        aria-keyshortcuts={
          dragDisabled
            ? 'Enter'
            : 'Enter Shift+Enter Meta+ArrowUp Meta+ArrowDown'
        }
        onPointerDownCapture={(event) => {
          draggedRef.current = false;
          pointerStartRef.current = { x: event.clientX, y: event.clientY };
        }}
        onClick={(event) => {
          const start = pointerStartRef.current;
          pointerStartRef.current = null;
          const moved =
            start !== null &&
            Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 6;
          if (draggedRef.current || moved) {
            draggedRef.current = false;
            return;
          }
          onOpen();
        }}
        onFocus={onSelect}
        onKeyDown={(event) => {
          if (
            dragDisabled &&
            !event.nativeEvent.isComposing &&
            !event.metaKey &&
            !event.altKey &&
            !event.shiftKey &&
            event.key === 'Enter'
          ) {
            event.preventDefault();
            if (!event.repeat) onOpen();
            return;
          }
          if (dragDisabled) return;
          if (
            !event.nativeEvent.isComposing &&
            event.shiftKey &&
            !event.metaKey &&
            !event.altKey &&
            event.key === 'Enter'
          ) {
            event.preventDefault();
            if (!event.repeat) onAddTask();
            return;
          }
          if (
            !event.nativeEvent.isComposing &&
            !event.shiftKey &&
            !event.metaKey &&
            !event.altKey &&
            event.key === 'Enter'
          ) {
            event.preventDefault();
            if (!event.repeat) {
              if (mobileLayoutMatches()) onOpen();
              else onEditTitle();
            }
            return;
          }
          if (
            !event.metaKey ||
            event.altKey ||
            event.shiftKey ||
            !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
              event.key,
            )
          )
            return;
          event.preventDefault();
          if (!event.repeat)
            onMove(
              event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1,
            );
        }}
      />
      {children}
    </section>
  );
}

function MobileProjectPreview({ group }: { group: TaskGroup }) {
  const visibleTasks = group.tasks.slice(0, PROJECT_PREVIEW_TASK_LIMIT);

  return (
    <div className="project-card-mobile-preview" aria-hidden="true">
      {visibleTasks.length ? (
        visibleTasks.map((task) => (
          <span className="project-card-mobile-task" key={task.id}>
            {splitTaskText(task.text).title || 'Без названия'}
          </span>
        ))
      ) : (
        <span className="project-card-mobile-empty">Нет дел</span>
      )}
      {group.tasks.length > visibleTasks.length && (
        <small>Ещё {group.tasks.length - visibleTasks.length}</small>
      )}
    </div>
  );
}

function ProjectTitle({
  id,
  title,
  editing,
  location,
  onStartEditing,
  onStopEditing,
  onChange,
}: {
  id: string;
  title: string;
  editing: boolean;
  location: 'card' | 'dialog';
  onStartEditing: () => void;
  onStopEditing: () => void;
  onChange: (title: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  return (
    <input
      ref={inputRef}
      id={id}
      className="backlog-group-title"
      value={title}
      readOnly={!editing}
      tabIndex={location === 'dialog' || editing ? 0 : -1}
      aria-label="Название проекта"
      data-editing={editing || undefined}
      onClick={() => {
        if (!editing && location === 'dialog' && mobileLayoutMatches())
          onStartEditing();
      }}
      onDoubleClick={() => {
        if (!editing && location === 'dialog') onStartEditing();
      }}
      onBlur={onStopEditing}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (!editing && event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          if (location === 'dialog' || !mobileLayoutMatches()) onStartEditing();
          return;
        }
        if (!editing) return;
        event.stopPropagation();
        if (event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function ProjectMenu({
  groupIndex,
  groupCount,
  onMove,
  onRemove,
}: {
  groupIndex: number;
  groupCount: number;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="more-button project-menu-button"
        render={<button type="button" aria-label="Действия с проектом" />}
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          disabled={groupIndex === 0}
          onClick={() => onMove(-1)}
        >
          Переместить раньше
          <DropdownMenuShortcut>⌘↑</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={groupIndex === groupCount - 1}
          onClick={() => onMove(1)}
        >
          Переместить позже
          <DropdownMenuShortcut>⌘↓</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onRemove}>
          Удалить проект → дела в Сегодня
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ProjectInformation({
  group,
  editorId,
  onChange,
}: {
  group: TaskGroup;
  editorId: string;
  onChange: (content: string) => void;
}) {
  return (
    <section className="project-info">
      <ProjectInfoEditor
        id={editorId}
        value={group.content ?? ''}
        ariaLabel="Информация о проекте"
        onChange={onChange}
      />
    </section>
  );
}

function projectInfoPreview(content: string) {
  const plain = content
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(^|\s)[#>*_`~-]+(?=\S)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.match(/^.*?[.!?…](?=\s|$)/)?.[0] ?? plain;
}

function ProjectInfoEditor({
  id,
  value,
  ariaLabel,
  onChange,
}: {
  id: string;
  value: string;
  ariaLabel: string;
  onChange: (content: string) => void;
}) {
  return (
    <Suspense
      fallback={<div className="markdown-editor-loading">Загрузка…</div>}
    >
      <MarkdownEditor
        id={id}
        value={value}
        placeholder="Информация о проекте"
        ariaLabel={ariaLabel}
        onChange={onChange}
      />
    </Suspense>
  );
}

function BacklogTaskRow({
  task,
  project,
  projects,
  selected,
  editing,
  onSelect,
  onEdit,
  onStopEditing,
  onNavigate,
  onMove,
  canMoveUp,
  canMoveDown,
  onUpdate,
  onAddBelow,
  onTake,
  onFinish,
  onDiscard,
}: {
  task: Task;
  project: TaskGroup;
  projects: TaskGroup[];
  selected: boolean;
  editing: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onStopEditing: (refocus?: boolean) => void;
  onNavigate: (direction: -1 | 1) => void;
  onMove: (direction: -1 | 1) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onUpdate: (change: (task: Task) => Task) => void;
  onAddBelow: () => void;
  onTake: () => void;
  onFinish: () => void;
  onDiscard: () => void;
}) {
  const hasName = hasTaskTitle(task.text);
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({
      id: task.id,
      disabled: !hasName,
      data: { kind: 'task' },
    });
  const swipe = useTaskSwipe(
    onFinish,
    onDiscard,
    editing || !hasName || isDragging,
  );

  function handleShortcut(event: React.KeyboardEvent<HTMLElement>) {
    if (
      event.key === 'Enter' &&
      event.shiftKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.nativeEvent.isComposing &&
      (isTextEditor(event.target) ||
        (event.target as HTMLElement).closest('[data-task-focus]'))
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) onAddBelow();
      return true;
    }
    return backlogShortcut(event, {
      edit: onEdit,
      navigate: onNavigate,
      move: hasName ? onMove : () => {},
      finish: hasName ? onFinish : () => {},
      discard: onDiscard,
    });
  }

  return (
    <article
      ref={setNodeRef}
      id={`backlog-task-${task.id}`}
      data-task-card
      {...cardDragListeners(listeners, editing)}
      {...swipe}
      onKeyDownCapture={handleShortcut}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        backgroundColor: categoryTint(task, projects, project),
      }}
      className={`backlog-task ${selected ? 'selected' : ''} ${editing ? 'editing' : ''} ${isDragging ? 'dragging' : ''}`}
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
      {editing ? (
        <TaskTextEditor
          text={task.text}
          ariaLabel="Название дела"
          onDone={onStopEditing}
          onDiscard={onDiscard}
          onShortcut={handleShortcut}
          onChange={(text) =>
            onUpdate((current) => ({
              ...current,
              text,
            }))
          }
        />
      ) : (
        <button data-task-focus className="backlog-task-text" onClick={onEdit}>
          <TaskTextPreview text={task.text} revealDescription={selected} />
        </button>
      )}
      <div className="task-actions backlog-task-actions">
        <TaskQuickActions
          disabled={!hasName}
          onFinish={onFinish}
          onDiscard={onDiscard}
        />
        <ProjectCategoryMenu
          projects={projects}
          projectId={task.projectId === undefined ? project.id : task.projectId}
          disabled={!hasName}
          onChange={(projectId) =>
            onUpdate((current) => ({ ...current, projectId }))
          }
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            className="more-button"
            render={
              <button
                type="button"
                data-no-drag
                aria-label="Действия с делом"
              />
            }
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="task-menu" align="end">
            <DropdownMenuItem disabled={!canMoveUp} onClick={() => onMove(-1)}>
              Переместить вверх
              <DropdownMenuShortcut>⌘↑</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canMoveDown} onClick={() => onMove(1)}>
              Переместить вниз
              <DropdownMenuShortcut>⌘↓</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!hasName} onClick={onFinish}>
              <Check /> Завершить{' '}
              <DropdownMenuShortcut>⌘↵</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!hasName} onClick={onTake}>
              <ArrowUpToLine /> Перенести в Сегодня
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDiscard}>
              Убрать<DropdownMenuShortcut>⌘⌫</DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </article>
  );
}
