'use client';

import {
  CalendarDays,
  CircleAlert,
  FileText,
  FolderKanban,
  History,
  Moon,
  NotebookPen,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ReviewsView } from '@/features/reviews/reviews-view';
import { RecentlyDeletedView } from '@/features/recovery/recently-deleted-view';
import { NotesView } from '@/features/notes/notes-view';
import { BacklogView } from '@/features/tasks/backlog-view';
import { focusTask, ScheduleView } from '@/features/tasks/schedule-view';
import {
  TemplatesView,
  type TemplateLayout,
} from '@/features/templates/templates-view';
import {
  type AppData,
  type MonthTemplateRule,
  type MonthTemplateSchedule,
  type Note,
  type ReviewPeriod,
  type ReviewResult,
  type Rule,
  type Task,
  type TaskGroup,
} from '@/lib/data';
import { dateKey, shiftedDay } from '@/lib/date-time';
import type { EditorTextHistory } from '@/lib/editor-text-history';
import {
  recentDeletions,
  restoreDeletion,
  type DeletedObject,
  type RecentDeletion,
} from '@/lib/recent-deletions';
import type { LocalData } from '@/lib/sync/types';
import {
  acceptTemplateSuggestion,
  skipTemplateSuggestion,
  appendMonthTemplateRule,
  createMonthFromTemplate,
  defaultMonthTemplateSchedule,
  moveMonthTemplateRuleTo,
  removeMonthTemplateRule as removeMonthTemplateRuleFromData,
  updateMonthTemplateRule as updateMonthTemplateRuleInData,
} from '@/lib/month-template';
import {
  isEmptyNote,
  moveNote as moveNoteInData,
  prependNote,
  removeNote as removeNoteFromData,
  updateNote as updateNoteInData,
} from '@/lib/note-operations';
import {
  appendRule,
  moveRule as moveRuleInData,
  moveRuleTo,
  removeRule as removeRuleFromData,
  restoreRule,
  updateRule as updateRuleInData,
} from '@/lib/rule-operations';
import {
  completePeriodReview,
  createPeriodReview,
  dueReviewPeriods,
  insertGoal,
  insertReviewResult,
  moveGoal as moveGoalInData,
  moveReviewResult as moveReviewResultInData,
  removeGoal as removeGoalFromData,
  removeReviewResult as removeReviewResultFromData,
  reviewForPeriod,
  updateGoal as updateGoalInData,
  updateReviewResult as updateReviewResultInData,
} from '@/lib/review-operations';
import {
  insertBacklogTask,
  insertTaskAfter,
  moveBacklogGroup as moveBacklogGroupInData,
  moveBacklogGroupTo as moveBacklogGroupToInData,
  moveBacklogTask as moveBacklogTaskInData,
  moveBacklogTaskVertically as moveBacklogTaskVerticallyInData,
  moveScheduledTask,
  moveScheduledTaskToDay,
  finishScheduledTask,
  removeBacklogTask as removeBacklogTaskFromData,
  removeBacklogGroup as removeBacklogGroupFromData,
  removeScheduledTask,
  restoreScheduledTask,
  sendScheduledTaskToBacklog,
  takeBacklogTask as takeBacklogTaskFromData,
  takeFutureTask as takeFutureTaskFromData,
  toggleScheduledTaskTimer,
  updateBacklogTask as updateBacklogTaskInData,
  updateScheduledTask,
  updateScheduledTasks,
} from '@/lib/task-operations';
import { hasTaskTitle } from '@/lib/task-text';
import {
  useSyncedAppData,
  type LocalSaveState,
  type SyncState,
} from '@/hooks/use-synced-app-data';
import { mobileLayoutMatches } from '@/hooks/use-mobile-layout';

type View = 'today' | 'backlog' | 'notes' | 'templates' | 'reviews' | 'deleted';
const viewHashes = new Map<View, string>([
  ['today', '#schedule'],
  ['backlog', '#projects'],
  ['notes', '#notes'],
  ['templates', '#templates'],
  ['reviews', '#reviews'],
  ['deleted', '#deleted'],
]);

type UndoState = {
  message: string;
  restore: (current: AppData) => AppData;
  visible: boolean;
  deletedId?: string;
} | null;

function forgetDeletion(id: string) {
  return (local: LocalData): LocalData => ({
    ...local,
    deleted: local.deleted?.filter((entry) => entry.id !== id),
  });
}

function restoreRecent(data: AppData, entry: RecentDeletion) {
  const now = new Date();
  return recentDeletions([entry], now.getTime()).length
    ? restoreDeletion(data, entry, dateKey(now))
    : data;
}

function uid() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

function viewFromHash(hash: string): View {
  for (const [view, viewHash] of viewHashes) {
    if (hash === viewHash) return view;
  }
  return 'today';
}

function viewFromLocation(): View {
  return window.location.hash
    ? viewFromHash(window.location.hash)
    : mobileLayoutMatches()
      ? 'notes'
      : 'today';
}

function isTextEditor(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.matches('input, textarea, [contenteditable="true"]') ||
      target.closest('[contenteditable="true"]') != null)
  );
}

const syncProblemLabels: Partial<Record<SyncState, string>> = {
  offline: 'Без сети · Повторить',
  auth: 'Нужен вход',
  conflict: 'Нужно выбрать версию',
  error: 'Ошибка синхронизации · Повторить',
};

function StorageIndicator({
  saveState,
  syncState,
  onProblem,
}: {
  saveState: LocalSaveState;
  syncState: SyncState;
  onProblem: () => void;
}) {
  const problem =
    saveState === 'error'
      ? 'Ошибка сохранения · Повторить'
      : syncProblemLabels[syncState];

  return (
    <div className="storage-status">
      {problem ? (
        <button
          type="button"
          title={problem}
          aria-label={problem}
          onClick={onProblem}
        >
          <CircleAlert aria-hidden="true" />
        </button>
      ) : syncState === 'syncing' ? (
        <output>
          <span className="sr-only">Синхронизация</span>
          <span className="sync-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </output>
      ) : null}
    </div>
  );
}

export default function Home() {
  const [view, setView] = useState<View>(viewFromLocation);
  const [darkTheme, setDarkTheme] = useState(() =>
    document.documentElement.classList.contains('dark'),
  );
  const [now, setNow] = useState(() => Date.now());
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [undo, setUndo] = useState<UndoState>(null);
  const newNoteIdRef = useRef<string | null>(null);
  const [syncPanelOpen, setSyncPanelOpen] = useState(false);
  const [scheduleExpanded, setScheduleExpanded] = useState<
    Record<string, boolean>
  >({ future: true });
  const [templateLayout, setTemplateLayout] = useState<TemplateLayout>({
    grouped: true,
    collapsed: [],
  });
  const todayKey = dateKey(new Date(now));
  const {
    data,
    dataRef,
    local,
    saveState,
    syncState,
    commit,
    retryLocalLoad,
    synchronize,
    resolveConflict,
  } = useSyncedAppData(todayKey);

  function toggleTheme() {
    const next = !darkTheme;
    const root = document.documentElement;
    root.classList.toggle('dark', next);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        'content',
        getComputedStyle(root).getPropertyValue('--background').trim(),
      );
    setDarkTheme(next);
    try {
      localStorage.setItem('notes-theme', next ? 'dark' : 'light');
    } catch {
      // The switch still works for the open page if preferences cannot be stored.
    }
  }

  function navigate(nextView: View) {
    const nextHash = viewHashes.get(nextView) ?? '';
    if (window.location.hash !== nextHash) {
      const url = new URL(window.location.href);
      url.hash = nextHash;
      window.history.pushState(null, '', url);
    }
    setView(nextView);
  }

  useEffect(() => {
    if (window.location.hash || view !== 'notes') return;
    const url = new URL(window.location.href);
    url.hash = viewHashes.get('notes')!;
    window.history.replaceState(null, '', url);
  }, [view]);

  useEffect(() => {
    const restoreView = () => setView(viewFromLocation());
    window.addEventListener('popstate', restoreView);
    window.addEventListener('hashchange', restoreView);
    return () => {
      window.removeEventListener('popstate', restoreView);
      window.removeEventListener('hashchange', restoreView);
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [view]);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    if (
      !('serviceWorker' in navigator) ||
      process.env.NODE_ENV !== 'production'
    )
      return;
    let refreshing = false;
    const applyUpdate = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', applyUpdate);
    const entryScript = document.querySelector<HTMLScriptElement>(
      'script[type="module"][src*="/assets/"]',
    )?.src;
    const build = entryScript
      ? new URL(entryScript).pathname.split('/').at(-1)
      : 'app';
    navigator.serviceWorker
      .register(
        `/service-worker.js?build=${encodeURIComponent(build ?? 'app')}`,
      )
      .catch(() => undefined);
    return () =>
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        applyUpdate,
      );
  }, []);

  function commitWithUndo(
    message: string,
    change: (current: AppData) => AppData,
    restore: (current: AppData) => AppData,
  ) {
    if (!dataRef.current) return;
    registerUndo(message, restore);
    commit(change);
  }

  function registerUndo(
    message: string,
    restore: (current: AppData) => AppData,
  ) {
    setUndo({ message, restore, visible: true });
  }

  function deleteWithRecovery(
    message: string,
    object: DeletedObject,
    index: number,
    change: (current: AppData) => AppData,
  ) {
    const entry: RecentDeletion = {
      ...object,
      index,
      id: uid(),
      deletedAt: Date.now(),
    };
    commit(change, (current) => ({
      ...current,
      deleted: [entry, ...(current.deleted ?? [])],
    }));
    setUndo({
      message,
      restore: (current) => restoreRecent(current, entry),
      visible: true,
      deletedId: entry.id,
    });
  }

  function restoreRecentDeletion(entry: RecentDeletion) {
    commit(
      (current) => restoreRecent(current, entry),
      forgetDeletion(entry.id),
    );
    if (undo?.deletedId === entry.id) setUndo(null);
  }

  function restoreUndo() {
    if (!undo) return false;
    setUndo(null);
    commit(
      undo.restore,
      undo.deletedId ? forgetDeletion(undo.deletedId) : undefined,
    );
    return true;
  }

  useEffect(() => {
    function handleUndo(event: KeyboardEvent) {
      if (
        !undo ||
        (!event.metaKey && !event.ctrlKey) ||
        event.shiftKey ||
        event.key.toLowerCase() !== 'z' ||
        isTextEditor(event.target)
      )
        return;
      event.preventDefault();
      const currentUndo = undo;
      setUndo(null);
      commit(
        currentUndo.restore,
        currentUndo.deletedId
          ? forgetDeletion(currentUndo.deletedId)
          : undefined,
      );
    }
    window.addEventListener('keydown', handleUndo);
    return () => window.removeEventListener('keydown', handleUndo);
  }, [commit, undo]);

  useEffect(() => {
    if (!undo?.visible) return;
    const visibleUndo = undo;
    const timeout = window.setTimeout(
      () =>
        setUndo((current) =>
          current === visibleUndo ? { ...current, visible: false } : current,
        ),
      10_000,
    );
    return () => window.clearTimeout(timeout);
  }, [undo]);

  function updateTasks(day: string, change: (tasks: Task[]) => Task[]) {
    commit((current) => updateScheduledTasks(current, day, change));
  }

  function addTask(day: string, afterId?: string | null) {
    const id = uid();
    updateTasks(day, (tasks) =>
      insertTaskAfter(tasks, { id, text: '', intervals: [] }, afterId),
    );
    return id;
  }

  function updateTask(day: string, id: string, change: (task: Task) => Task) {
    commit((current) => updateScheduledTask(current, day, id, change));
  }

  function runTimer(day: string, id: string) {
    if (day !== todayKey) return;
    commit((current) => toggleScheduledTaskTimer(current, day, id, Date.now()));
  }

  function finishTask(day: string, id: string) {
    const task = dataRef.current?.schedule[day]?.find(
      (candidate) => candidate.id === id,
    );
    if (!task) return;
    const index = dataRef.current!.schedule[day].findIndex(
      (item) => item.id === id,
    );
    const historyId = uid();
    const stamp = Date.now();
    commitWithUndo(
      'Дело завершено',
      (current) =>
        finishScheduledTask(current, {
          day,
          id,
          historyId,
          stamp,
          finishedDay: todayKey,
        }),
      (current) => ({
        ...restoreScheduledTask(current, day, task, index),
        history: current.history.filter((item) => item.id !== historyId),
      }),
    );
  }

  function discardTask(day: string, id: string) {
    const tasks = dataRef.current?.schedule[day] ?? [];
    const index = tasks.findIndex((item) => item.id === id);
    const task = tasks[index];
    if (!task) return;
    if (!hasTaskTitle(task.text)) {
      commit((current) => removeScheduledTask(current, day, id));
      return;
    }
    deleteWithRecovery(
      'Дело убрано без истории',
      { kind: 'scheduled', task, day },
      index,
      (current) => removeScheduledTask(current, day, id),
    );
  }

  function moveTask(day: string, id: string, direction: -1 | 1) {
    commit((current) =>
      moveScheduledTask(current, {
        day,
        id,
        direction,
        adjacentDay: shiftedDay(day, direction),
        today: todayKey,
        now: Date.now(),
      }),
    );
  }

  function moveTaskToDay(
    sourceDay: string,
    id: string,
    targetDay: string,
    targetId?: string,
  ) {
    commit((current) =>
      moveScheduledTaskToDay(current, {
        sourceDay,
        id,
        targetDay,
        targetId,
        today: todayKey,
        now: Date.now(),
      }),
    );
  }

  function sendTaskToBacklog(day: string, id: string, targetGroupId: string) {
    const tasks = dataRef.current?.schedule[day] ?? [];
    const index = tasks.findIndex((task) => task.id === id);
    const original = tasks[index];
    if (
      !original ||
      !(dataRef.current?.backlog ?? []).some(
        (group) => group.id === targetGroupId,
      )
    )
      return;
    commitWithUndo(
      'Перенесено в проекты',
      (current) =>
        sendScheduledTaskToBacklog(current, day, id, Date.now(), targetGroupId),
      (current) => ({
        ...restoreScheduledTask(current, day, original, index),
        backlog: (current.backlog ?? []).map((group) => ({
          ...group,
          tasks: group.tasks.filter((candidate) => candidate.id !== id),
        })),
      }),
    );
  }

  function updateBacklog(change: (groups: TaskGroup[]) => TaskGroup[]) {
    commit((current) => ({
      ...current,
      backlog: change(current.backlog ?? []),
    }));
  }

  function addBacklogGroup() {
    const id = uid();
    updateBacklog((groups) => [
      ...groups,
      { id, title: 'Новый проект', content: '', tasks: [] },
    ]);
    return id;
  }

  function addBacklogTask(groupId: string, afterId?: string | null) {
    const id = uid();
    commit((current) =>
      insertBacklogTask(
        current,
        groupId,
        { id, text: '', intervals: [] },
        afterId,
      ),
    );
    return id;
  }

  function renameBacklogGroup(id: string, title: string) {
    updateBacklog((groups) =>
      groups.map((group) => (group.id === id ? { ...group, title } : group)),
    );
  }

  function setBacklogGroupContent(
    id: string,
    content: string,
    history: EditorTextHistory,
  ) {
    if (!dataRef.current?.backlog?.some((group) => group.id === id)) return;
    commit(
      (current) => ({
        ...current,
        backlog: current.backlog?.map((group) =>
          group.id === id ? { ...group, content } : group,
        ),
      }),
      (current) => ({
        ...current,
        projectHistory: { ...current.projectHistory, [id]: history },
      }),
    );
  }

  function setBacklogGroupHue(id: string, pastelHue?: number) {
    updateBacklog((groups) =>
      groups.map((group) =>
        group.id === id ? { ...group, pastelHue, color: undefined } : group,
      ),
    );
  }

  function removeBacklogGroup(id: string) {
    const groups = dataRef.current?.backlog ?? [];
    const index = groups.findIndex((group) => group.id === id);
    const group = groups[index];
    if (!group) return;
    deleteWithRecovery(
      'Проект удалён',
      { kind: 'project', project: group, day: todayKey },
      index,
      (current) => removeBacklogGroupFromData(current, id, todayKey),
    );
  }

  function moveBacklogGroup(id: string, direction: -1 | 1) {
    commit((current) => moveBacklogGroupInData(current, id, direction));
  }

  function moveBacklogGroupTo(sourceId: string, targetId: string) {
    commit((current) => moveBacklogGroupToInData(current, sourceId, targetId));
  }

  function updateBacklogTask(
    groupId: string,
    id: string,
    change: (task: Task) => Task,
  ) {
    commit((current) => updateBacklogTaskInData(current, groupId, id, change));
  }

  function moveBacklogTask(
    sourceGroupId: string,
    id: string,
    targetGroupId: string,
    targetId?: string,
  ) {
    commit((current) =>
      moveBacklogTaskInData(current, {
        sourceGroupId,
        id,
        targetGroupId,
        targetId,
      }),
    );
  }

  function moveBacklogTaskVertically(
    groupId: string,
    id: string,
    direction: -1 | 1,
  ) {
    commit((current) =>
      moveBacklogTaskVerticallyInData(current, groupId, id, direction),
    );
  }

  function discardBacklogTask(groupId: string, id: string) {
    const group = dataRef.current?.backlog?.find(
      (candidate) => candidate.id === groupId,
    );
    const index = group?.tasks.findIndex((task) => task.id === id) ?? -1;
    const task = group?.tasks[index];
    if (!task || index < 0) return;
    if (!hasTaskTitle(task.text)) {
      commit((current) => removeBacklogTaskFromData(current, groupId, id));
      return;
    }
    deleteWithRecovery(
      'Дело убрано',
      { kind: 'project-task', task, projectId: groupId },
      index,
      (current) => removeBacklogTaskFromData(current, groupId, id),
    );
  }

  function finishBacklogTask(groupId: string, id: string) {
    const group = dataRef.current?.backlog?.find(
      (candidate) => candidate.id === groupId,
    );
    const index = group?.tasks.findIndex((task) => task.id === id) ?? -1;
    const task = group?.tasks[index];
    if (!task || !hasTaskTitle(task.text)) return;
    const historyId = uid();
    const stamp = Date.now();
    commitWithUndo(
      'Дело завершено',
      (current) =>
        finishScheduledTask(
          takeBacklogTaskFromData(current, groupId, id, todayKey),
          { day: todayKey, id, historyId, stamp, finishedDay: todayKey },
        ),
      (current) => ({
        ...current,
        backlog: (current.backlog ?? []).map((candidate) => {
          if (
            candidate.id !== groupId ||
            candidate.tasks.some((item) => item.id === id)
          )
            return candidate;
          const tasks = [...candidate.tasks];
          tasks.splice(Math.min(index, tasks.length), 0, task);
          return { ...candidate, tasks };
        }),
        history: current.history.filter((item) => item.id !== historyId),
      }),
    );
  }

  function takeBacklogTask(groupId: string, id: string) {
    const group = dataRef.current?.backlog?.find(
      (candidate) => candidate.id === groupId,
    );
    const index = group?.tasks.findIndex((task) => task.id === id) ?? -1;
    const task = group?.tasks[index];
    if (!task || index < 0) return;
    commitWithUndo(
      'Перенесено в Сегодня',
      (current) => takeBacklogTaskFromData(current, groupId, id, todayKey),
      (current) => ({
        ...current,
        backlog: (current.backlog ?? []).map((candidate) => {
          if (candidate.id !== groupId) return candidate;
          const liveTask = current.schedule[todayKey]?.find(
            (item) => item.id === id,
          );
          if (!liveTask || candidate.tasks.some((item) => item.id === id))
            return candidate;
          const tasks = [...candidate.tasks];
          tasks.splice(Math.min(index, tasks.length), 0, {
            ...liveTask,
            projectId:
              liveTask.projectId === groupId
                ? task.projectId
                : liveTask.projectId,
          });
          return { ...candidate, tasks };
        }),
        schedule: {
          ...current.schedule,
          [todayKey]: (current.schedule[todayKey] ?? []).filter(
            (item) => item.id !== id,
          ),
        },
      }),
    );
  }

  function takeFutureTask(day: string, id: string) {
    if (day <= todayKey) return;
    const tasks = dataRef.current?.schedule[day] ?? [];
    const index = tasks.findIndex((task) => task.id === id);
    const task = tasks[index];
    if (!task) return;
    commitWithUndo(
      'Перенесено в Сегодня',
      (current) => takeFutureTaskFromData(current, day, id, todayKey),
      (current) => {
        const liveTask = current.schedule[todayKey]?.find(
          (item) => item.id === id,
        );
        if (!liveTask) return current;
        return restoreScheduledTask(
          {
            ...current,
            schedule: {
              ...current.schedule,
              [todayKey]: current.schedule[todayKey].filter(
                (item) => item.id !== id,
              ),
            },
          },
          day,
          liveTask,
          index,
        );
      },
    );
    focusTask(day, tasks[index + 1]?.id ?? tasks[index - 1]?.id);
  }

  function dropTask(day: string, sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    updateTasks(day, (tasks) => {
      const from = tasks.findIndex((task) => task.id === sourceId);
      const to = tasks.findIndex((task) => task.id === targetId);
      if (from < 0 || to < 0) return tasks;
      const next = [...tasks];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  function updateNote(id: string, change: (note: Note) => Note) {
    commit((current) => updateNoteInData(current, id, change));
  }

  function updateNoteContent(
    id: string,
    content: string,
    history: EditorTextHistory,
  ) {
    if (!dataRef.current?.notes.some((note) => note.id === id)) return;
    if (newNoteIdRef.current === id && content.trim())
      newNoteIdRef.current = null;
    commit(
      (current) =>
        updateNoteInData(current, id, (note) => ({ ...note, content })),
      (current) => ({
        ...current,
        noteHistory: { ...current.noteHistory, [id]: history },
      }),
    );
  }

  function createNote() {
    const id = uid();
    const note: Note = { id, title: '', content: '', color: 'white' };
    commit((current) => prependNote(current, note));
    newNoteIdRef.current = id;
    setOpenNoteId(id);
  }

  function openNoteById(id: string) {
    const note = dataRef.current?.notes.find(
      (candidate) => candidate.id === id,
    );
    if (!note) return;
    newNoteIdRef.current = null;
    setOpenNoteId(id);
  }

  function closeNote(id: string) {
    const note = dataRef.current?.notes.find(
      (candidate) => candidate.id === id,
    );
    if (newNoteIdRef.current === id && note && isEmptyNote(note))
      commit((current) => removeNoteFromData(current, id));
    newNoteIdRef.current = null;
    setOpenNoteId(null);
  }

  function deleteNote(id: string) {
    const current = dataRef.current;
    const index = current?.notes.findIndex((note) => note.id === id) ?? -1;
    if (!current || index < 0) return;
    const note = current.notes[index];
    newNoteIdRef.current = null;
    deleteWithRecovery(
      'Заметка удалена',
      { kind: 'note', note },
      index,
      (data) => removeNoteFromData(data, id),
    );
    setOpenNoteId(null);
  }

  function moveNote(sourceId: string, targetId: string) {
    commit((current) => moveNoteInData(current, sourceId, targetId));
  }

  function createRule() {
    const id = uid();
    commit((current) => appendRule(current, { id, text: '' }));
    return id;
  }

  function updateRule(id: string, change: (rule: Rule) => Rule) {
    commit((current) => updateRuleInData(current, id, change));
  }

  function moveRule(id: string, direction: -1 | 1) {
    commit((current) => moveRuleInData(current, id, direction));
  }

  function dropRule(sourceId: string, targetId: string) {
    commit((current) => moveRuleTo(current, sourceId, targetId));
  }

  function discardRule(id: string) {
    const rules = dataRef.current?.rules ?? [];
    const index = rules.findIndex((rule) => rule.id === id);
    const rule: Rule | undefined = rules[index];
    if (!rule) return;
    if (!rule.text.trim()) {
      commit((current) => removeRuleFromData(current, id));
      return;
    }
    commitWithUndo(
      'План удалён',
      (current) => removeRuleFromData(current, id),
      (current) => restoreRule(current, rule, index),
    );
  }

  function addMonthTemplateRule(kind: MonthTemplateSchedule['kind']) {
    const id = uid();
    const rule: MonthTemplateRule = {
      id,
      text: '',
      schedule: defaultMonthTemplateSchedule(kind, new Date(now)),
    };
    commit((current) => appendMonthTemplateRule(current, rule));
    requestAnimationFrame(() =>
      document.getElementById(`template-rule-${id}`)?.focus(),
    );
  }

  function updateMonthTemplateRule(
    id: string,
    change: (rule: MonthTemplateRule) => MonthTemplateRule,
  ) {
    commit((current) => updateMonthTemplateRuleInData(current, id, change));
  }

  function removeMonthTemplateRule(id: string) {
    const rules = dataRef.current?.monthPlanning?.rules ?? [];
    const index = rules.findIndex((rule) => rule.id === id);
    const rule = rules[index];
    if (!rule) return;
    deleteWithRecovery(
      'Шаблон удалён',
      { kind: 'template', rule },
      index,
      (current) => removeMonthTemplateRuleFromData(current, id),
    );
  }

  function moveMonthTemplateRule(sourceId: string, targetId: string) {
    commit((current) => moveMonthTemplateRuleTo(current, sourceId, targetId));
  }

  function acceptSuggestion(ruleId: string, day: string, targetDay: string) {
    if (targetDay < todayKey) return;
    const taskId = uid();
    commit((current) =>
      acceptTemplateSuggestion(current, { ruleId, day, targetDay, taskId }),
    );
  }

  function skipSuggestion(ruleId: string, day: string) {
    commit((current) => skipTemplateSuggestion(current, ruleId, day));
  }

  function createMonth(month: string) {
    commit((current) => createMonthFromTemplate(current, month));
  }

  function startReview(period: ReviewPeriod) {
    const current = dataRef.current;
    const existing = current ? reviewForPeriod(current, period) : undefined;
    if (existing) return existing.id;
    const id = uid();
    commit((latest) =>
      createPeriodReview(latest, {
        id,
        period,
        createdAt: Date.now(),
      }),
    );
    return id;
  }

  function updateReviewResult(
    reviewId: string,
    resultId: string,
    change: (result: ReviewResult) => ReviewResult,
  ) {
    commit((current) =>
      updateReviewResultInData(current, reviewId, resultId, change),
    );
  }

  function addReviewResult(reviewId: string, afterId?: string) {
    const id = uid();
    commit((current) =>
      insertReviewResult(
        current,
        reviewId,
        { id, text: '', included: true },
        afterId,
      ),
    );
    return id;
  }

  function moveReviewResult(
    reviewId: string,
    sourceId: string,
    targetId: string,
  ) {
    commit((current) =>
      moveReviewResultInData(current, reviewId, sourceId, targetId),
    );
  }

  function removeReviewResult(reviewId: string, resultId: string) {
    commit((current) =>
      removeReviewResultFromData(current, reviewId, resultId),
    );
  }

  function completeReview(reviewId: string) {
    commit((current) => completePeriodReview(current, reviewId, Date.now()));
  }

  function addGoal(period: ReviewPeriod, afterId?: string) {
    const id = uid();
    commit((current) => insertGoal(current, { id, period, text: '' }, afterId));
    return id;
  }

  function moveGoal(sourceId: string, targetId: string) {
    commit((current) => moveGoalInData(current, sourceId, targetId));
  }

  function updateGoal(id: string, text: string) {
    commit((current) =>
      updateGoalInData(current, id, (goal) => ({ ...goal, text })),
    );
  }

  function removeGoal(id: string) {
    commit((current) => removeGoalFromData(current, id));
  }

  if (!data)
    return saveState === 'error' ? (
      <main className="loading-screen">
        <div className="loading-error">
          <p>Не удалось открыть локальные записи.</p>
          <Button variant="outline" onClick={retryLocalLoad}>
            Повторить
          </Button>
        </div>
      </main>
    ) : (
      <main className="loading-screen">Открываю локальные записи…</main>
    );

  const openNote = data.notes.find((note) => note.id === openNoteId) ?? null;
  const reviewDebtCount = dueReviewPeriods(data, todayKey).length;

  const navigation = (
    <>
      <NavButton
        active={view === 'today'}
        icon={<NotebookPen />}
        onClick={() => navigate('today')}
      >
        Расписание
      </NavButton>
      <NavButton
        active={view === 'backlog'}
        icon={<FolderKanban />}
        onClick={() => navigate('backlog')}
      >
        Проекты
      </NavButton>
      <NavButton
        active={view === 'notes'}
        icon={<FileText />}
        onClick={() => navigate('notes')}
      >
        Заметки
      </NavButton>
    </>
  );
  const handleStorageProblem = () => {
    if (saveState === 'error') void synchronize();
    else if (syncState === 'auth') window.location.assign('/login');
    else if (syncState === 'conflict') setSyncPanelOpen(true);
    else void synchronize();
  };
  const storageIndicator = (
    <StorageIndicator
      saveState={saveState}
      syncState={syncState}
      onProblem={handleStorageProblem}
    />
  );
  const themeToggle = (
    <button
      className="utility-button theme-toggle"
      type="button"
      aria-pressed={darkTheme}
      aria-label="Тёмная тема"
      onClick={toggleTheme}
    >
      {darkTheme ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
      <span>Тёмная тема</span>
    </button>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => navigate('today')}>
          <span className="brand-full">notes</span>
          <span className="brand-compact">n</span>
        </button>
        <nav aria-label="Основная навигация">{navigation}</nav>
        <div className="sidebar-spacer" />
        <button
          className={`utility-button ${view === 'templates' ? 'active' : ''}`}
          onClick={() => navigate('templates')}
        >
          <CalendarDays />
          <span>Шаблоны</span>
        </button>
        <button
          className={`utility-button ${view === 'deleted' ? 'active' : ''}`}
          onClick={() => navigate('deleted')}
        >
          <Trash2 />
          <span>Недавно удалённое</span>
        </button>
        <button
          className={`utility-button reviews-nav-button ${view === 'reviews' ? 'active' : ''} ${reviewDebtCount ? 'has-debt' : ''}`}
          onClick={() => navigate('reviews')}
        >
          <History />
          <span>Итоги</span>
          {reviewDebtCount > 0 && <strong>{reviewDebtCount}</strong>}
        </button>
        {themeToggle}
        {storageIndicator}
      </aside>

      <header className="mobile-header">
        {themeToggle}
        <div className="mobile-tools">
          {storageIndicator}
          <button
            className={view === 'templates' ? 'active' : ''}
            onClick={() => navigate('templates')}
            aria-label="Шаблоны месяцев"
          >
            <CalendarDays />
          </button>
          <button
            className={view === 'deleted' ? 'active' : ''}
            onClick={() => navigate('deleted')}
            aria-label="Недавно удалённое"
          >
            <Trash2 />
          </button>
          <button
            className={`${view === 'reviews' ? 'active' : ''} ${reviewDebtCount ? 'has-debt' : ''}`}
            onClick={() => navigate('reviews')}
            aria-label={`Итоги${reviewDebtCount ? `: ожидает ${reviewDebtCount}` : ''}`}
          >
            <History />
            {reviewDebtCount > 0 && <strong>{reviewDebtCount}</strong>}
          </button>
        </div>
      </header>

      <main className="main-content">
        {view === 'today' && (
          <ScheduleView
            data={data}
            now={now}
            todayKey={todayKey}
            expanded={scheduleExpanded}
            onExpandedChange={(key, open) =>
              setScheduleExpanded((current) => ({ ...current, [key]: open }))
            }
            addTask={addTask}
            updateTask={updateTask}
            runTimer={runTimer}
            finishTask={finishTask}
            discardTask={discardTask}
            moveTask={moveTask}
            dropTask={dropTask}
            moveTaskToDay={moveTaskToDay}
            sendTaskToBacklog={sendTaskToBacklog}
            takeFutureTask={takeFutureTask}
            createMonth={createMonth}
            acceptSuggestion={acceptSuggestion}
            skipSuggestion={skipSuggestion}
            openTemplates={() => navigate('templates')}
            rules={data.rules ?? []}
            addRule={createRule}
            updateRule={updateRule}
            removeRule={discardRule}
            moveRule={moveRule}
            dropRule={dropRule}
          />
        )}
        {view === 'backlog' && (
          <BacklogView
            groups={data.backlog ?? []}
            addGroup={addBacklogGroup}
            addTask={addBacklogTask}
            renameGroup={renameBacklogGroup}
            setGroupContent={setBacklogGroupContent}
            projectHistory={local?.projectHistory}
            setGroupHue={setBacklogGroupHue}
            removeGroup={removeBacklogGroup}
            moveGroup={moveBacklogGroup}
            moveGroupTo={moveBacklogGroupTo}
            updateTask={updateBacklogTask}
            moveTask={moveBacklogTask}
            moveTaskVertically={moveBacklogTaskVertically}
            discardTask={discardBacklogTask}
            finishTask={finishBacklogTask}
            takeTask={takeBacklogTask}
          />
        )}
        {view === 'notes' && (
          <NotesView
            notes={data.notes}
            openNote={openNote}
            openNoteById={openNoteById}
            closeNote={closeNote}
            deleteNote={deleteNote}
            updateNote={updateNote}
            updateContent={updateNoteContent}
            textHistory={
              openNote ? local?.noteHistory?.[openNote.id] : undefined
            }
            createNote={createNote}
            moveNote={moveNote}
            undo={undo}
            restoreUndo={restoreUndo}
          />
        )}
        {view === 'templates' && (
          <TemplatesView
            projects={data.backlog ?? []}
            rules={data.monthPlanning?.rules ?? []}
            today={new Date(now)}
            layout={templateLayout}
            onLayoutChange={setTemplateLayout}
            addRule={addMonthTemplateRule}
            updateRule={updateMonthTemplateRule}
            removeRule={removeMonthTemplateRule}
            moveRule={moveMonthTemplateRule}
          />
        )}
        {view === 'deleted' && (
          <RecentlyDeletedView
            entries={recentDeletions(local?.deleted, now)}
            restore={restoreRecentDeletion}
          />
        )}
        {view === 'reviews' && (
          <ReviewsView
            data={data}
            now={now}
            startReview={startReview}
            updateResult={updateReviewResult}
            addResult={addReviewResult}
            moveResult={moveReviewResult}
            removeResult={removeReviewResult}
            completeReview={completeReview}
            addGoal={addGoal}
            moveGoal={moveGoal}
            updateGoal={updateGoal}
            removeGoal={removeGoal}
          />
        )}
      </main>

      <nav className="mobile-nav" aria-label="Основная навигация">
        {navigation}
      </nav>

      {undo?.visible && !(view === 'notes' && openNote) && (
        <output className="undo-bar">
          <span>{undo.message}</span>
          <Button variant="ghost" onClick={restoreUndo}>
            <RotateCcw /> Отменить
          </Button>
        </output>
      )}

      <Dialog open={syncPanelOpen} onOpenChange={setSyncPanelOpen}>
        <DialogContent className="sync-dialog">
          <DialogTitle>Данные изменились на двух устройствах</DialogTitle>
          <p>
            Автоматически соединить версии без риска не получилось. Выбери,
            какую оставить; до выбора эта версия продолжает храниться на этом
            устройстве.
          </p>
          <div className="sync-dialog-actions">
            <Button
              variant="outline"
              onClick={() => {
                resolveConflict('remote');
                setSyncPanelOpen(false);
              }}
            >
              Взять с сервера
            </Button>
            <Button
              onClick={() => {
                resolveConflict('local');
                setSyncPanelOpen(false);
              }}
            >
              Оставить это устройство
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NavButton({
  active,
  icon,
  children,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      className={`nav-button ${active ? 'active' : ''}`}
      onClick={onClick}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}
