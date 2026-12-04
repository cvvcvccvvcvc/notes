import type {
  AppData,
  MonthPlanning,
  MonthTemplateRule,
  MonthTemplateSchedule,
  HistoryItem,
  Task,
  TaskGroup,
} from './data';
import { ENTITY_ID_MAX_LENGTH } from './data';
import { dateKey } from './date-time';
import { leadingTaskTime } from './task-text';

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_KEY = /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;

function stableRuleIdSuffix(value: string) {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return [first, second]
    .map((part) => (part >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

function monthTemplateTaskId(ruleId: string, day: string) {
  const full = `month-template:${ruleId}:${day}`;
  if (full.length <= ENTITY_ID_MAX_LENGTH) return full;
  const suffix = `:${stableRuleIdSuffix(ruleId)}:${day}`;
  return `month-template:${ruleId.slice(
    0,
    ENTITY_ID_MAX_LENGTH - 'month-template:'.length - suffix.length,
  )}${suffix}`;
}

function parseMonth(month: string) {
  if (!MONTH_KEY.test(month)) throw new Error(`Invalid month key: ${month}`);
  const [year, number] = month.split('-').map(Number);
  return { year, monthIndex: number - 1 };
}

function monthDates(month: string) {
  const { year, monthIndex } = parseMonth(month);
  const length = new Date(year, monthIndex + 1, 0).getDate();
  return Array.from(
    { length },
    (_, index) => new Date(year, monthIndex, index + 1, 12),
  );
}

function planning(data: AppData): MonthPlanning {
  return data.monthPlanning ?? { rules: [], createdMonths: [] };
}

function updateMonthTemplateRules(
  data: AppData,
  change: (rules: MonthTemplateRule[]) => MonthTemplateRule[],
) {
  const monthPlanning = planning(data);
  const rules = change(monthPlanning.rules);
  if (rules === monthPlanning.rules) return data;
  return { ...data, monthPlanning: { ...monthPlanning, rules } };
}

export function appendMonthTemplateRule(
  data: AppData,
  rule: MonthTemplateRule,
) {
  return restoreMonthTemplateRule(data, rule, planning(data).rules.length);
}

export function restoreMonthTemplateRule(
  data: AppData,
  rule: MonthTemplateRule,
  index: number,
) {
  return updateMonthTemplateRules(data, (rules) => {
    if (rules.some((candidate) => candidate.id === rule.id)) return rules;
    const next = [...rules];
    next.splice(Math.max(0, index), 0, rule);
    return next;
  });
}

export function updateMonthTemplateRule(
  data: AppData,
  id: string,
  change: (rule: MonthTemplateRule) => MonthTemplateRule,
) {
  const rules = planning(data).rules;
  const index = rules.findIndex((rule) => rule.id === id);
  if (index < 0) return data;
  const rule = change(rules[index]);
  if (rule === rules[index]) return data;
  const next = [...rules];
  next[index] = rule;
  return updateMonthTemplateRules(data, () => next);
}

export function removeMonthTemplateRule(data: AppData, id: string) {
  const rules = planning(data).rules;
  if (!rules.some((rule) => rule.id === id)) return data;
  return updateMonthTemplateRules(data, () =>
    rules.filter((rule) => rule.id !== id),
  );
}

export function moveMonthTemplateRuleTo(
  data: AppData,
  sourceId: string,
  targetId: string,
) {
  if (sourceId === targetId) return data;
  return updateMonthTemplateRules(data, (rules) => {
    const from = rules.findIndex((rule) => rule.id === sourceId);
    const to = rules.findIndex((rule) => rule.id === targetId);
    if (from < 0 || to < 0) return rules;
    const next = [...rules];
    const [rule] = next.splice(from, 1);
    next.splice(to, 0, rule);
    return next;
  });
}

export function groupMonthTemplateRules(
  rules: readonly MonthTemplateRule[],
  projects: readonly TaskGroup[],
) {
  const projectRules = new Map(
    projects.map((project) => [project.id, [] as MonthTemplateRule[]]),
  );
  const unassigned: MonthTemplateRule[] = [];
  for (const rule of rules) {
    const group = rule.projectId ? projectRules.get(rule.projectId) : undefined;
    (group ?? unassigned).push(rule);
  }
  const groups: { project: TaskGroup | null; rules: MonthTemplateRule[] }[] =
    projects.map((project) => ({
      project,
      rules: projectRules.get(project.id)!,
    }));
  groups.push({ project: null, rules: unassigned });
  return groups.filter((group) => group.rules.length);
}

function dayNumber(day: string) {
  if (!DAY_KEY.test(day)) return null;
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year, month - 1, date) / 86_400_000;
}

export function defaultMonthTemplateSchedule(
  kind: MonthTemplateSchedule['kind'],
  today = new Date(),
): MonthTemplateSchedule {
  if (kind === 'daily') return { kind };
  if (kind === 'weekly') return { kind, weekdays: [today.getDay()] };
  if (kind === 'monthly') return { kind, day: today.getDate() };
  if (kind === 'fortnightly') return { kind, anchorDay: dateKey(today) };
  return { kind, month: today.getMonth() + 1, day: today.getDate() };
}

export function weeklyTemplateDays(
  schedule: Extract<MonthTemplateSchedule, { kind: 'weekly' }>,
) {
  return (
    schedule.weekdays ??
    (schedule.weekday === undefined ? [] : [schedule.weekday])
  );
}

export function nextMonthKey(data: AppData, today: string) {
  const currentMonth = today.slice(0, 7);
  const latest = [...planning(data).createdMonths, currentMonth]
    .filter((month) => MONTH_KEY.test(month))
    .sort()
    .at(-1)!;
  const { year, monthIndex } = parseMonth(latest);
  const next = new Date(year, monthIndex + 1, 1, 12);
  return dateKey(next).slice(0, 7);
}

function matchingTemplateRules(rules: MonthTemplateRule[], date: Date) {
  const key = dateKey(date);
  return rules.filter((rule) => {
    if (!rule.text.trim()) return false;
    if (rule.schedule.kind === 'daily') return true;
    if (rule.schedule.kind === 'weekly')
      return weeklyTemplateDays(rule.schedule).includes(date.getDay());
    if (rule.schedule.kind === 'monthly')
      return date.getDate() === rule.schedule.day;
    if (rule.schedule.kind === 'annual')
      return (
        date.getMonth() + 1 === rule.schedule.month &&
        date.getDate() === rule.schedule.day
      );
    const anchor = dayNumber(rule.schedule.anchorDay);
    const candidate = dayNumber(key);
    return (
      anchor !== null && candidate !== null && (candidate - anchor) % 14 === 0
    );
  });
}

export function monthTemplateTaskCount(data: AppData, month: string) {
  const rules = planning(data).rules;
  return monthDates(month).reduce(
    (count, date) => count + matchingTemplateRules(rules, date).length,
    0,
  );
}

/** Expose calendar dates; unaccepted template suggestions never become tasks. */
export function createMonthFromTemplate(data: AppData, month: string) {
  const currentPlanning = planning(data);
  if (currentPlanning.createdMonths.includes(month)) return data;
  const schedule = { ...data.schedule };
  for (const date of monthDates(month)) schedule[dateKey(date)] ??= [];
  return {
    ...data,
    schedule,
    monthPlanning: {
      ...currentPlanning,
      createdMonths: [...currentPlanning.createdMonths, month].sort(),
    },
  };
}

export type TemplateSuggestion = {
  id: string;
  day: string;
  rule: MonthTemplateRule;
};

function normalizedTemplateText(text: string) {
  return (leadingTaskTime(text)?.text ?? text)
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('ru');
}

function matchesRule(rule: MonthTemplateRule, item: Task | HistoryItem) {
  if (item.templateRuleId) return item.templateRuleId === rule.id;
  const id = 'taskId' in item ? String(item.taskId) : item.id;
  const originalDay = id.slice(-10);
  return (
    (DAY_KEY.test(originalDay) &&
      id === monthTemplateTaskId(rule.id, originalDay)) ||
    normalizedTemplateText(item.text) === normalizedTemplateText(rule.text)
  );
}

/** Check actual plans and the completion day, never a task's original date. */
export function templateSuggestions(
  data: AppData,
  days: string[],
): TemplateSuggestion[] {
  const currentPlanning = planning(data);
  const skipped = new Set(currentPlanning.skippedOccurrences ?? []);
  const requested = new Set(days);
  const completed = new Map<string, HistoryItem[]>();
  for (const item of data.history) {
    const day = item.finishedDay ?? dateKey(new Date(item.finishedAt));
    if (requested.has(day)) {
      const items = completed.get(day) ?? [];
      items.push(item);
      completed.set(day, items);
    }
  }
  return [...requested].flatMap((day) =>
    matchingTemplateRules(
      currentPlanning.rules,
      new Date(`${day}T12:00:00`),
    ).flatMap((rule) => {
      const id = monthTemplateTaskId(rule.id, day);
      if (
        skipped.has(id) ||
        (data.schedule[day] ?? []).some((task) => matchesRule(rule, task)) ||
        (completed.get(day) ?? []).some((item) => matchesRule(rule, item))
      )
        return [];
      return [{ id, day, rule }];
    }),
  );
}

export function skipTemplateSuggestion(
  data: AppData,
  ruleId: string,
  day: string,
) {
  const suggestion = templateSuggestions(data, [day]).find(
    (item) => item.rule.id === ruleId,
  );
  if (!suggestion) return data;
  const currentPlanning = planning(data);
  return {
    ...data,
    monthPlanning: {
      ...currentPlanning,
      skippedOccurrences: [
        ...(currentPlanning.skippedOccurrences ?? []),
        suggestion.id,
      ],
    },
  };
}

export function acceptTemplateSuggestion(
  data: AppData,
  input: {
    ruleId: string;
    day: string;
    targetDay: string;
    taskId: string;
  },
) {
  const suggestion = templateSuggestions(data, [input.day]).find(
    (item) => item.rule.id === input.ruleId,
  );
  if (
    !suggestion ||
    !DAY_KEY.test(input.targetDay) ||
    dateKey(new Date(`${input.targetDay}T12:00:00`)) !== input.targetDay
  )
    return data;
  if (
    Object.values(data.schedule).some((tasks) =>
      tasks.some((task) => task.id === input.taskId),
    ) ||
    (data.backlog ?? []).some((group) =>
      group.tasks.some((task) => task.id === input.taskId),
    )
  )
    return data;
  const parsed = leadingTaskTime(suggestion.rule.text.trim());
  const usedIds = new Set([
    ...Object.values(data.schedule)
      .flat()
      .map((task) => task.id),
    ...(data.backlog ?? []).flatMap((group) =>
      group.tasks.map((task) => task.id),
    ),
    ...data.history.map((item) => item.taskId),
  ]);
  const task: Task = {
    id: usedIds.has(suggestion.id) ? input.taskId : suggestion.id,
    templateRuleId: suggestion.rule.id,
    text: parsed?.text ?? suggestion.rule.text.trim(),
    intervals: [],
    ...(parsed ? { plannedStart: parsed.plannedStart } : {}),
    ...(suggestion.rule.color ? { color: suggestion.rule.color } : {}),
    ...(suggestion.rule.projectId !== undefined
      ? { projectId: suggestion.rule.projectId }
      : {}),
    ...(suggestion.rule.autoComplete ? { autoComplete: true } : {}),
  };
  return {
    ...data,
    schedule: {
      ...data.schedule,
      [input.targetDay]: [...(data.schedule[input.targetDay] ?? []), task],
    },
  };
}
