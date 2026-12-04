import assert from 'node:assert/strict';
import test from 'node:test';

import type { AppData, HistoryItem } from './data';
import {
  appendGoal,
  appendReviewResult,
  completePeriodReview,
  createPeriodReview,
  currentReviewPeriod,
  dueReviewPeriods,
  goalsForPeriod,
  historyByCalendarPeriod,
  historyByProject,
  historyItemsForPeriod,
  insertGoal,
  insertReviewResult,
  moveGoal,
  moveReviewResult,
  moveReviewPeriod,
  reviewPeriodRange,
  sourceReviewsForPeriod,
  updateReviewResult,
} from './review-operations';

function data(overrides: Partial<AppData> = {}): AppData {
  return {
    version: 5,
    schedule: {},
    notes: [],
    history: [],
    goals: [],
    reviews: [],
    ...overrides,
  };
}

void test('history groups by project identity even when a project changes name or shares a color', () => {
  const task: HistoryItem = {
    id: 'a',
    taskId: 'a',
    text: 'Дело',
    finishedAt: 1,
    intervals: [],
  };
  const groups = historyByProject([
    task,
    {
      ...task,
      id: 'b',
      project: { id: 'x', title: 'Старое имя', color: 'blue' },
    },
    {
      ...task,
      id: 'c',
      project: { id: 'y', title: 'Другой проект', color: 'blue' },
    },
    {
      ...task,
      id: 'd',
      project: { id: 'x', title: 'Новое имя', color: 'rose' },
    },
  ]);
  assert.deepEqual(
    groups.map(({ title, items }) => [title, items.map(({ id }) => id)]),
    [
      ['Новое имя', ['b', 'd']],
      ['Другой проект', ['c']],
      ['Без проекта', ['a']],
    ],
  );
});

void test('weeks remain Monday through Sunday across month boundaries', () => {
  const week = currentReviewPeriod('week', '2026-09-01');
  assert.deepEqual(week, { kind: 'week', key: '2026-08-31' });
  assert.deepEqual(reviewPeriodRange(week), {
    start: '2026-08-31',
    end: '2026-09-06',
  });
  assert.deepEqual(moveReviewPeriod(week, 1), {
    kind: 'week',
    key: '2026-09-07',
  });
});

void test('review history groups by calendar week or month within the selected period', () => {
  const history: HistoryItem[] = [
    '2025-12-31',
    '2026-01-01',
    '2026-01-04',
    '2026-01-31',
    '2026-02-01',
  ].map((day) => ({
    id: day,
    taskId: day,
    text: 'Дело',
    finishedDay: day,
    finishedAt: new Date(`${day}T12:00:00`).getTime(),
    intervals: [],
  }));
  const current = data({ history });
  const january = historyItemsForPeriod(current, {
    kind: 'month',
    key: '2026-01',
  });
  const year = historyItemsForPeriod(current, { kind: 'year', key: '2026' });
  const groupDays = ({ key, items }: { key: string; items: HistoryItem[] }) => [
    key,
    items.map((item) => item.finishedDay),
  ];

  assert.deepEqual(historyByCalendarPeriod(january, 'week').map(groupDays), [
    ['2025-12-29', ['2026-01-01', '2026-01-04']],
    ['2026-01-26', ['2026-01-31']],
  ]);
  assert.deepEqual(historyByCalendarPeriod(year, 'month').map(groupDays), [
    ['2026-01', ['2026-01-01', '2026-01-04', '2026-01-31']],
    ['2026-02', ['2026-02-01']],
  ]);
});

void test('every missed finished period remains due until completed', () => {
  const current = data({ reviewTrackingStartedOn: '2026-08-31' });
  assert.deepEqual(dueReviewPeriods(current, '2026-09-15'), [
    { kind: 'week', key: '2026-08-24' },
    { kind: 'month', key: '2026-08' },
    { kind: 'week', key: '2026-08-31' },
    { kind: 'week', key: '2026-09-07' },
  ]);

  const withFirstCompleted = {
    ...current,
    reviews: [
      {
        id: 'review-one',
        period: { kind: 'week' as const, key: '2026-08-31' },
        results: [],
        goalSnapshot: [],
        status: 'completed' as const,
        createdAt: 1,
        completedAt: 2,
      },
    ],
  };
  assert.deepEqual(dueReviewPeriods(withFirstCompleted, '2026-09-15'), [
    { kind: 'week', key: '2026-08-24' },
    { kind: 'month', key: '2026-08' },
    { kind: 'week', key: '2026-09-07' },
  ]);
});

void test('first launch only adopts periods that become due from that day', () => {
  assert.deepEqual(
    dueReviewPeriods(
      data({ reviewTrackingStartedOn: '2026-09-07' }),
      '2026-09-07',
    ),
    [{ kind: 'week', key: '2026-08-31' }],
  );
});

void test('review edits its own snapshot without changing day history', () => {
  const current = appendGoal(
    data({
      history: [
        {
          id: 'history-one',
          taskId: 'task-one',
          text: 'Сделать черновик',
          finishedAt: 10,
          finishedDay: '2026-09-02',
          intervals: [],
        },
      ],
    }),
    {
      id: 'goal-one',
      period: { kind: 'week', key: '2026-08-31' },
      text: 'Запустить черновик',
    },
  );
  const started = createPeriodReview(current, {
    id: 'review-one',
    period: { kind: 'week', key: '2026-08-31' },
    createdAt: 20,
  });
  assert.deepEqual(started.reviews?.[0].results, []);
  const withResult = appendReviewResult(started, 'review-one', {
    id: 'result-one',
    text: 'Черновик',
    included: true,
  });
  const edited = updateReviewResult(
    withResult,
    'review-one',
    'result-one',
    (result) => ({ ...result, text: 'Черновик готов' }),
  );
  const completed = completePeriodReview(edited, 'review-one', 30);

  assert.equal(completed.history[0].text, 'Сделать черновик');
  assert.equal(completed.reviews?.[0].results[0].text, 'Черновик готов');
  assert.deepEqual(completed.reviews?.[0].goalSnapshot, ['Запустить черновик']);
  assert.equal(completed.reviews?.[0].status, 'completed');
});

void test('month and year reference only completed summaries of the next smaller period', () => {
  const week = { kind: 'week' as const, key: '2026-08-31' };
  const month = { kind: 'month' as const, key: '2026-09' };
  const current = data({
    reviews: [
      {
        id: 'week',
        period: week,
        status: 'completed',
        results: [],
        goalSnapshot: [],
        createdAt: 1,
      },
      {
        id: 'month',
        period: month,
        status: 'completed',
        results: [],
        goalSnapshot: [],
        createdAt: 2,
      },
    ],
  });
  assert.deepEqual(
    sourceReviewsForPeriod(current, month).map((review) => review.id),
    ['week'],
  );
  assert.deepEqual(
    sourceReviewsForPeriod(current, { kind: 'year', key: '2026' }).map(
      (review) => review.id,
    ),
    ['month'],
  );
});

void test('goals and results keep their IDs when inserted and reordered', () => {
  const week = { kind: 'week' as const, key: '2026-08-31' };
  const month = { kind: 'month' as const, key: '2026-09' };
  const current = data({
    goals: [
      { id: 'first', period: week, text: 'Первое' },
      { id: 'month-goal', period: month, text: 'Месяц' },
      { id: 'second', period: week, text: 'Второе' },
    ],
    reviews: [
      {
        id: 'review',
        period: week,
        status: 'draft',
        goalSnapshot: [],
        createdAt: 1,
        results: [
          { id: 'result-a', text: 'А', included: true },
          { id: 'result-b', text: 'Б', included: true },
        ],
      },
    ],
  });

  const inserted = insertGoal(
    current,
    { id: 'between', period: week, text: 'Между' },
    'first',
  );
  const moved = moveGoal(inserted, 'second', 'first');
  assert.deepEqual(
    goalsForPeriod(moved, week).map((goal) => goal.id),
    ['second', 'first', 'between'],
  );
  assert.equal(moveGoal(moved, 'second', 'month-goal'), moved);

  const withResult = insertReviewResult(
    moved,
    'review',
    { id: 'result-middle', text: 'Между', included: true },
    'result-a',
  );
  const reordered = moveReviewResult(
    withResult,
    'review',
    'result-b',
    'result-a',
  );
  assert.deepEqual(
    reordered.reviews?.[0].results.map((result) => result.id),
    ['result-b', 'result-a', 'result-middle'],
  );
});
