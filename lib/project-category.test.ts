import assert from 'node:assert/strict';
import test from 'node:test';

import type { AppData } from './data';
import { categoryTint } from './project-category';
import { finishScheduledTask, takeBacklogTask } from './task-operations';

void test('project membership supplies a default category and history keeps the original project', () => {
  const day = '2026-12-04';
  const data: AppData = {
    version: 9,
    schedule: {},
    history: [],
    notes: [],
    backlog: [
      {
        id: 'study',
        title: 'Учёба',
        pastelHue: 200,
        tasks: [
          { id: 'a', text: 'Учебное дело', intervals: [] },
          { id: 'b', text: 'Без проекта', intervals: [], projectId: null },
        ],
      },
    ],
  };
  const project = data.backlog![0];
  assert.equal(
    categoryTint(project.tasks[0], [project], project),
    'hsl(200 var(--project-tone, 68% 92%))',
  );
  assert.equal(
    categoryTint(project.tasks[1], [project], project),
    'var(--card, #fffefb)',
  );

  const moved = takeBacklogTask(data, 'study', 'a', day);
  const finished = finishScheduledTask(moved, {
    day,
    id: 'a',
    historyId: 'done',
    stamp: 10,
  });
  assert.deepEqual(finished.history[0].project, {
    id: 'study',
    title: 'Учёба',
    pastelHue: 200,
  });
  assert.equal(
    takeBacklogTask(data, 'study', 'b', day).schedule[day][0].projectId,
    null,
  );
});
