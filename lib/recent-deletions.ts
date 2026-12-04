import type { AppData, MonthTemplateRule, Note, Task, TaskGroup } from './data';
import { restoreMonthTemplateRule } from './month-template';
import { restoreNote } from './note-operations';
import {
  pauseTaskAt,
  restoreBacklogGroup,
  restoreScheduledTask,
} from './task-operations';

const retentionMs = 60 * 60 * 1_000;

export type DeletedObject =
  | { kind: 'note'; note: Note }
  | { kind: 'template'; rule: MonthTemplateRule }
  | { kind: 'project'; project: TaskGroup; day: string }
  | { kind: 'scheduled'; task: Task; day: string }
  | { kind: 'project-task'; task: Task; projectId: string };

export type RecentDeletion = DeletedObject & {
  id: string;
  deletedAt: number;
  index: number;
};

export function recentDeletions(entries: RecentDeletion[] = [], now: number) {
  return entries.filter((entry) => now - entry.deletedAt < retentionMs);
}

export function restoreDeletion(
  data: AppData,
  entry: RecentDeletion,
  today: string,
) {
  if (entry.kind === 'note') return restoreNote(data, entry.note, entry.index);
  if (entry.kind === 'template')
    return restoreMonthTemplateRule(data, entry.rule, entry.index);
  if (entry.kind === 'project')
    return restoreBacklogGroup(
      data,
      entry.project,
      entry.index,
      entry.day < today ? today : entry.day,
    );

  const task = pauseTaskAt(entry.task, entry.deletedAt);
  if (
    Object.values(data.schedule).some((tasks) =>
      tasks.some(({ id }) => id === task.id),
    ) ||
    (data.backlog ?? []).some((project) =>
      project.tasks.some(({ id }) => id === task.id),
    )
  )
    return data;

  if (entry.kind === 'scheduled') {
    const day = entry.day < today ? today : entry.day;
    return restoreScheduledTask(data, day, task, entry.index);
  }
  const project = data.backlog?.find(({ id }) => id === entry.projectId);
  if (!project) {
    const { backlogGroupId: _removed, ...remaining } = task;
    return restoreScheduledTask(
      data,
      today,
      remaining,
      data.schedule[today]?.length ?? 0,
    );
  }
  const tasks = [...project.tasks];
  tasks.splice(Math.min(entry.index, tasks.length), 0, {
    ...task,
    backlogGroupId: project.id,
  });
  return {
    ...data,
    backlog: data.backlog!.map((group) =>
      group === project ? { ...group, tasks } : group,
    ),
  };
}
