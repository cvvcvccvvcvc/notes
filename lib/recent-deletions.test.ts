import assert from 'node:assert/strict';
import test from 'node:test';

import type { AppData } from './data';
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
