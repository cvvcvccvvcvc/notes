import assert from 'node:assert/strict';
import test from 'node:test';

import type { AppData, MonthTemplateRule } from './data';
import { removeMonthTemplateRule } from './month-template';
import {
  recentDeletions,
  restoreDeletion,
  type RecentDeletion,
} from './recent-deletions';
import { removeBacklogGroup, moveScheduledTaskToDay } from './task-operations';

const day = '2026-12-04';
const task = { id: 'a', text: 'План', intervals: [] };
const project = {
  id: 'work',
  title: 'Работа',
  tasks: [{ ...task, backlogGroupId: 'work' }],
};
const data: AppData = {
  version: 9,
  schedule: {},
  notes: [],
  backlog: [project],
  history: [],
};

void test('restoring a deleted project leaves tasks that were moved elsewhere in place', () => {
  const removed = removeBacklogGroup(data, project.id, day);
  const nextDay = '2026-12-05';
  const moved = moveScheduledTaskToDay(removed, {
    sourceDay: day,
    id: task.id,
    targetDay: nextDay,
    today: day,
    now: 10,
  });
  const restored = restoreDeletion(
    moved,
    { id: 'd', kind: 'project', project, day, index: 0, deletedAt: 100 },
    day,
  );

  assert.deepEqual(restored.backlog, [{ ...project, tasks: [] }]);
  assert.equal(restored.schedule[nextDay][0].id, task.id);
  assert.equal(
    restoreDeletion(
      restored,
      { id: 't', kind: 'scheduled', task, day, index: 0, deletedAt: 100 },
      day,
    ),
    restored,
  );
});

void test('deleted scheduled tasks are restored to today if their day has passed', () => {
  const entry: RecentDeletion = {
    id: 'd',
    kind: 'scheduled',
    task,
    day,
    index: 0,
    deletedAt: 100,
  };
  const today = '2026-12-05';
  assert.deepEqual(
    restoreDeletion({ ...data, backlog: [] }, entry, today).schedule,
    {
      [today]: [task],
    },
  );
  assert.equal(recentDeletions([entry], 3_600_099).length, 1);
  assert.equal(recentDeletions([entry], 3_600_100).length, 0);
});

void test('restoring a persisted template keeps its identity, position and settings', () => {
  const first: MonthTemplateRule = {
    id: 'first',
    text: 'Утро',
    schedule: { kind: 'daily' },
  };
  const last: MonthTemplateRule = {
    id: 'last',
    text: 'Вечер',
    schedule: { kind: 'daily' },
  };
  const rule: MonthTemplateRule = {
    id: 'weekly',
    text: 'Тренировка',
    schedule: { kind: 'weekly', weekdays: [1, 3, 5] },
    autoComplete: true,
    projectId: project.id,
  };
  const current: AppData = {
    ...data,
    monthPlanning: {
      rules: [first, rule, last],
      createdMonths: ['2026-12'],
      skippedOccurrences: ['month-template:weekly:2026-12-04'],
    },
  };
  const entry: RecentDeletion = {
    kind: 'template',
    id: 'deleted-rule',
    rule,
    index: 1,
    deletedAt: 100,
  };
  const snapshot = structuredClone(entry);
  const removed = removeMonthTemplateRule(current, rule.id);
  const restored = restoreDeletion(removed, snapshot, day);

  assert.deepEqual(restored.monthPlanning, current.monthPlanning);
  assert.equal(restoreDeletion(restored, snapshot, day), restored);
});
