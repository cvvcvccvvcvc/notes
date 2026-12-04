import {
  ArrowDown,
  ArrowUp,
  CalendarCheck2,
  ChevronDown,
  Plus,
  Trash2,
} from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { ProjectCategoryMenu } from '@/features/tasks/project-category-menu';
import { categoryTint, projectTint } from '@/lib/project-category';
import { cardDragListeners, SortableList } from '@/lib/sorting';
import type {
  MonthTemplateRule,
  MonthTemplateSchedule,
  TaskGroup,
} from '@/lib/data';
import {
  defaultMonthTemplateSchedule,
  groupMonthTemplateRules,
  weeklyTemplateDays,
} from '@/lib/month-template';

const weekdays = [
  'воскресенье',
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
];
const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
const shortWeekdays = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

const months = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const scheduleKinds: Array<{
  value: MonthTemplateSchedule['kind'];
  label: string;
}> = [
  { value: 'daily', label: 'каждый день' },
  { value: 'weekly', label: 'каждую неделю' },
  { value: 'monthly', label: 'каждый месяц' },
  { value: 'annual', label: 'каждый год' },
];

export type TemplateLayout = { grouped: boolean; collapsed: (string | null)[] };

type TemplatesViewProps = {
  projects: TaskGroup[];
  rules: MonthTemplateRule[];
  today: Date;
  layout: TemplateLayout;
  onLayoutChange: (layout: TemplateLayout) => void;
  addRule: (kind: MonthTemplateSchedule['kind']) => void;
  updateRule: (
    id: string,
    change: (rule: MonthTemplateRule) => MonthTemplateRule,
  ) => void;
  removeRule: (id: string) => void;
  moveRule: (sourceId: string, targetId: string) => void;
};

function scheduleLabel(schedule: MonthTemplateSchedule) {
  if (schedule.kind === 'daily') return 'каждый день';
  if (schedule.kind === 'weekly') {
    const days = weeklyTemplateDays(schedule);
    if (days.length === 1) return `${weekdays[days[0]]}, каждую неделю`;
    return `${weekdayOrder
      .filter((day) => days.includes(day))
      .map((day) => shortWeekdays[day])
      .join(', ')} · каждую неделю`;
  }
  if (schedule.kind === 'monthly')
    return `${schedule.day}-е число каждого месяца`;
  if (schedule.kind === 'fortnightly')
    return `раз в две недели · ${schedule.anchorDay}`;
  return `${schedule.day} ${months[schedule.month - 1]}, каждый год`;
}

function focusRule(id: string, editor = false) {
  requestAnimationFrame(() =>
    document
      .getElementById(
        editor ? `template-rule-editor-${id}` : `template-rule-${id}`,
      )
      ?.focus({ preventScroll: true }),
  );
}

export function TemplatesView({
  projects,
  rules,
  today,
  layout,
  onLayoutChange,
  addRule,
  updateRule,
  removeRule,
  moveRule,
}: TemplatesViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const previousIds = useRef(new Set(rules.map((rule) => rule.id)));
  const groups = layout.grouped
    ? groupMonthTemplateRules(rules, projects)
    : [{ project: null, rules }];
  const collapsed = new Set(layout.grouped ? layout.collapsed : []);
  const visibleRules = groups.flatMap((group) =>
    collapsed.has(group.project?.id ?? null) ? [] : group.rules,
  );

  useEffect(() => {
    const added = rules.find((rule) => !previousIds.current.has(rule.id));
    previousIds.current = new Set(rules.map((rule) => rule.id));
    if (added) {
      setSelectedId(added.id);
      setEditingId(added.id);
      focusRule(added.id, true);
    } else if (selectedId && !rules.some((rule) => rule.id === selectedId)) {
      setSelectedId(null);
      setEditingId(null);
    }
  }, [rules, selectedId]);

  function toggleRule(id: string) {
    setSelectedId((current) => (current === id ? null : id));
    setEditingId(null);
  }

  function expandGroup(id: string | null) {
    if (collapsed.has(id))
      onLayoutChange({
        ...layout,
        collapsed: layout.collapsed.filter((key) => key !== id),
      });
  }

  function toggleGroup(id: string | null, groupRules: MonthTemplateRule[]) {
    if (collapsed.has(id)) {
      expandGroup(id);
      return;
    }
    onLayoutChange({ ...layout, collapsed: [...layout.collapsed, id] });
    if (groupRules.some((rule) => rule.id === selectedId)) {
      setSelectedId(null);
      setEditingId(null);
    }
  }

  function createRule(kind: MonthTemplateSchedule['kind']) {
    expandGroup(null);
    addRule(kind);
  }

  function changeProject(ruleId: string, projectId: string | null) {
    expandGroup(projectId);
    updateRule(ruleId, (rule) => ({ ...rule, projectId }));
    focusRule(ruleId);
  }

  function editRule(id: string) {
    setSelectedId(id);
    setEditingId(id);
    focusRule(id, true);
  }

  function stopEditing(id: string) {
    setEditingId(null);
    focusRule(id);
  }

  function selectRelative(id: string, direction: -1 | 1) {
    const index = visibleRules.findIndex((rule) => rule.id === id);
    const target = visibleRules[index + direction];
    if (!target) return;
    setSelectedId(target.id);
    setEditingId(null);
    focusRule(target.id);
  }

  function moveSelected(id: string, direction: -1 | 1) {
    const siblings = groups.find((group) =>
      group.rules.some((rule) => rule.id === id),
    )?.rules;
    const index = siblings?.findIndex((rule) => rule.id === id) ?? -1;
    const target = siblings?.[index + direction];
    if (index < 0 || !target) return;
    moveRule(id, target.id);
    setEditingId(null);
    focusRule(id);
  }

  function removeSelected(id: string) {
    const index = visibleRules.findIndex((rule) => rule.id === id);
    const target = visibleRules[index + 1] ?? visibleRules[index - 1];
    removeRule(id);
    setSelectedId(target?.id ?? null);
    setEditingId(null);
    if (target) focusRule(target.id);
  }

  function handleShortcut(
    event: React.KeyboardEvent<HTMLElement>,
    rule: MonthTemplateRule,
  ) {
    if (event.nativeEvent.isComposing) return;
    const formField = (event.target as HTMLElement).matches('input, select');
    const remove =
      event.metaKey && (event.key === 'Backspace' || event.key === 'Delete');

    if (remove) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) removeSelected(rule.id);
      return;
    }
    if (formField) {
      if (
        editingId === rule.id &&
        !event.metaKey &&
        (event.key === 'Enter' || event.key === 'Escape')
      ) {
        event.preventDefault();
        stopEditing(rule.id);
      }
      return;
    }
    if (event.shiftKey || event.altKey || event.ctrlKey) return;

    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    if (!vertical && event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;

    const direction = event.key === 'ArrowUp' ? -1 : 1;
    if (vertical && event.metaKey) moveSelected(rule.id, direction);
    else if (vertical) selectRelative(rule.id, direction);
    else if (!event.metaKey) editRule(rule.id);
  }

  function renderRules(entries: MonthTemplateRule[]) {
    return (
      <SortableList items={entries.map((rule) => rule.id)} onMove={moveRule}>
        <div className="template-rules" data-sort-container>
          {entries.map((rule, index) => {
            const selected = selectedId === rule.id;
            const editing = editingId === rule.id;
            const selectedDays =
              rule.schedule.kind === 'weekly'
                ? weeklyTemplateDays(rule.schedule)
                : [];
            const autoLabel = rule.autoComplete
              ? 'Отключить автозавершение'
              : 'Автоматически завершать в конце дня';
            return (
              <SortableTemplateRule
                key={rule.id}
                id={rule.id}
                selected={selected}
                editing={editing}
                tint={categoryTint(rule, projects)}
              >
                {editing ? (
                  <div className="template-rule-main">
                    <input
                      id={`template-rule-editor-${rule.id}`}
                      className="template-rule-text-editor"
                      value={rule.text}
                      placeholder="Что добавить в расписание"
                      aria-label="Текст записи шаблона"
                      onBlur={() => setEditingId(null)}
                      onKeyDown={(event) => handleShortcut(event, rule)}
                      onChange={(event) =>
                        updateRule(rule.id, (current) => ({
                          ...current,
                          text: event.target.value,
                        }))
                      }
                    />
                    <span className="template-rule-summary">
                      {rule.autoComplete && (
                        <CalendarCheck2 aria-hidden="true" />
                      )}
                      {scheduleLabel(rule.schedule)}
                    </span>
                    <ChevronDown
                      className="template-rule-chevron"
                      aria-hidden="true"
                    />
                  </div>
                ) : (
                  <button
                    id={`template-rule-${rule.id}`}
                    className="template-rule-main"
                    type="button"
                    aria-label={`${rule.text || 'Без названия'}. ${scheduleLabel(rule.schedule)}${rule.autoComplete ? '. Автозавершение включено' : ''}`}
                    data-task-focus
                    aria-expanded={selected}
                    onClick={() => toggleRule(rule.id)}
                    onDoubleClick={() => editRule(rule.id)}
                    onKeyDown={(event) => handleShortcut(event, rule)}
                  >
                    <span className="template-rule-text">
                      {rule.text || 'Без названия'}
                    </span>
                    <span className="template-rule-summary">
                      {rule.autoComplete && (
                        <CalendarCheck2 aria-hidden="true" />
                      )}
                      {scheduleLabel(rule.schedule)}
                    </span>
                    <ChevronDown
                      className="template-rule-chevron"
                      aria-hidden="true"
                    />
                  </button>
                )}

                {selected && (
                  <div className="template-rule-controls">
                    <div className="template-rule-settings">
                      <select
                        value={rule.schedule.kind}
                        aria-label="Повтор"
                        onKeyDown={(event) => handleShortcut(event, rule)}
                        onChange={(event) =>
                          updateRule(rule.id, (current) => ({
                            ...current,
                            schedule: defaultMonthTemplateSchedule(
                              event.target
                                .value as MonthTemplateSchedule['kind'],
                              today,
                            ),
                          }))
                        }
                      >
                        {rule.schedule.kind === 'fortnightly' && (
                          <option value="fortnightly">
                            раз в две недели (старое правило)
                          </option>
                        )}
                        {scheduleKinds.map((kind) => (
                          <option value={kind.value} key={kind.value}>
                            {kind.label}
                          </option>
                        ))}
                      </select>

                      {rule.schedule.kind === 'weekly' && (
                        <fieldset
                          className="template-weekdays"
                          aria-label="Дни недели"
                        >
                          {weekdayOrder.map((day) => {
                            const active = selectedDays.includes(day);
                            return (
                              <button
                                key={day}
                                type="button"
                                className={active ? 'active' : ''}
                                title={weekdays[day]}
                                aria-label={weekdays[day]}
                                aria-pressed={active}
                                disabled={active && selectedDays.length === 1}
                                onClick={() =>
                                  updateRule(rule.id, (current) => {
                                    if (current.schedule.kind !== 'weekly')
                                      return current;
                                    const days = weeklyTemplateDays(
                                      current.schedule,
                                    );
                                    const nextDays = days.includes(day)
                                      ? days.filter((item) => item !== day)
                                      : [...days, day].sort((a, b) => a - b);
                                    if (!nextDays.length) return current;
                                    return {
                                      ...current,
                                      schedule: {
                                        kind: 'weekly',
                                        weekdays: nextDays,
                                      },
                                    };
                                  })
                                }
                              >
                                {shortWeekdays[day]}
                              </button>
                            );
                          })}
                        </fieldset>
                      )}

                      {rule.schedule.kind === 'monthly' && (
                        <select
                          value={rule.schedule.day}
                          aria-label="Число месяца"
                          onKeyDown={(event) => handleShortcut(event, rule)}
                          onChange={(event) =>
                            updateRule(rule.id, (current) => ({
                              ...current,
                              schedule: {
                                kind: 'monthly',
                                day: Number(event.target.value),
                              },
                            }))
                          }
                        >
                          {Array.from(
                            { length: 31 },
                            (_, index) => index + 1,
                          ).map((day) => (
                            <option value={day} key={day}>
                              {day}-е число
                            </option>
                          ))}
                        </select>
                      )}

                      {rule.schedule.kind === 'fortnightly' && (
                        <label className="template-date-field">
                          <span>от</span>
                          <input
                            type="date"
                            value={rule.schedule.anchorDay}
                            aria-label="Опорная дата"
                            onKeyDown={(event) => handleShortcut(event, rule)}
                            onChange={(event) =>
                              updateRule(rule.id, (current) => ({
                                ...current,
                                schedule: {
                                  kind: 'fortnightly',
                                  anchorDay: event.target.value,
                                },
                              }))
                            }
                          />
                        </label>
                      )}

                      {rule.schedule.kind === 'annual' && (
                        <div className="template-annual-date">
                          <select
                            value={rule.schedule.day}
                            aria-label="День месяца"
                            onKeyDown={(event) => handleShortcut(event, rule)}
                            onChange={(event) =>
                              updateRule(rule.id, (current) => ({
                                ...current,
                                schedule: {
                                  ...(current.schedule.kind === 'annual'
                                    ? current.schedule
                                    : { kind: 'annual', month: 1 }),
                                  day: Number(event.target.value),
                                },
                              }))
                            }
                          >
                            {Array.from(
                              { length: 31 },
                              (_, index) => index + 1,
                            ).map((day) => (
                              <option value={day} key={day}>
                                {day}
                              </option>
                            ))}
                          </select>
                          <select
                            value={rule.schedule.month}
                            aria-label="Месяц"
                            onKeyDown={(event) => handleShortcut(event, rule)}
                            onChange={(event) =>
                              updateRule(rule.id, (current) => ({
                                ...current,
                                schedule: {
                                  ...(current.schedule.kind === 'annual'
                                    ? current.schedule
                                    : { kind: 'annual', day: 1 }),
                                  month: Number(event.target.value),
                                },
                              }))
                            }
                          >
                            {months.map((month, index) => (
                              <option value={index + 1} key={month}>
                                {month}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <button
                        type="button"
                        className={`auto-complete-button ${rule.autoComplete ? 'active' : ''}`}
                        title={autoLabel}
                        aria-label={autoLabel}
                        aria-pressed={Boolean(rule.autoComplete)}
                        onClick={() =>
                          updateRule(rule.id, (current) => ({
                            ...current,
                            autoComplete: !current.autoComplete,
                          }))
                        }
                      >
                        <CalendarCheck2 aria-hidden="true" />
                      </button>
                    </div>

                    <div className="template-rule-tools">
                      <ProjectCategoryMenu
                        projects={projects}
                        projectId={rule.projectId}
                        onChange={(projectId) =>
                          changeProject(rule.id, projectId)
                        }
                      />
                      <button
                        type="button"
                        className="template-row-tool"
                        aria-label="Переместить выше"
                        title="Переместить выше · ⌘↑"
                        onClick={() => moveSelected(rule.id, -1)}
                        disabled={index === 0}
                      >
                        <ArrowUp aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="template-row-tool"
                        aria-label="Переместить ниже"
                        title="Переместить ниже · ⌘↓"
                        onClick={() => moveSelected(rule.id, 1)}
                        disabled={index === entries.length - 1}
                      >
                        <ArrowDown aria-hidden="true" />
                      </button>
                      <button
                        className="template-delete"
                        onClick={() => removeSelected(rule.id)}
                        aria-label="Удалить запись"
                        title="Удалить · ⌘Delete"
                        onKeyDown={(event) => handleShortcut(event, rule)}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                )}
              </SortableTemplateRule>
            );
          })}
        </div>
      </SortableList>
    );
  }

  return (
    <section
      className="templates-page"
      onPointerDownCapture={(event) => {
        if (
          !(event.target as HTMLElement).closest(
            '.template-rule, [data-template-group-toggle], [data-slot="dropdown-menu-content"]',
          )
        ) {
          setSelectedId(null);
          setEditingId(null);
        }
      }}
    >
      <div className="page-heading templates-heading">
        <div>
          <p className="eyebrow">Расписание</p>
          <h1>Шаблон месяцев</h1>
        </div>
        <fieldset className="template-layout-options" aria-label="Вид списка">
          <button
            type="button"
            aria-pressed={layout.grouped}
            onClick={() => onLayoutChange({ ...layout, grouped: true })}
          >
            По проектам
          </button>
          <button
            type="button"
            aria-pressed={!layout.grouped}
            onClick={() => onLayoutChange({ ...layout, grouped: false })}
          >
            Все
          </button>
        </fieldset>
      </div>
      <p className="templates-explanation">
        Шаблон показывает подсказки в расписании. Добавь нужные дела или
        пропусти их на конкретный день. Уже добавленные дела остаются
        самостоятельными.
      </p>

      {layout.grouped ? (
        <div className="template-groups">
          {groups.map(({ project, rules: groupRules }) => {
            const id = project?.id ?? null;
            const open = !collapsed.has(id);
            return (
              <section key={id === null ? 'unassigned' : `project:${id}`}>
                <button
                  type="button"
                  className="template-group-toggle"
                  data-template-group-toggle
                  aria-expanded={open}
                  onClick={() => toggleGroup(id, groupRules)}
                >
                  <span
                    className="project-swatch"
                    style={{
                      backgroundColor: projectTint(project ?? undefined),
                    }}
                    aria-hidden="true"
                  />
                  {project
                    ? project.title || 'Проект без названия'
                    : 'Без проекта'}
                  <ChevronDown aria-hidden="true" />
                </button>
                {open && renderRules(groupRules)}
              </section>
            );
          })}
        </div>
      ) : (
        renderRules(rules)
      )}

      {!rules.length && (
        <div className="templates-empty">
          Добавь постоянную запись — например, пару или день рождения.
        </div>
      )}

      <div className="template-add-actions">
        <Button variant="outline" onClick={() => createRule('daily')}>
          <Plus /> Каждый день
        </Button>
        <Button variant="outline" onClick={() => createRule('weekly')}>
          <Plus /> Каждую неделю
        </Button>
        <Button variant="outline" onClick={() => createRule('monthly')}>
          <Plus /> Каждый месяц
        </Button>
        <Button variant="outline" onClick={() => createRule('annual')}>
          <Plus /> Ежегодная дата
        </Button>
      </div>
    </section>
  );
}

function SortableTemplateRule({
  id,
  selected,
  editing,
  tint,
  children,
}: {
  id: string;
  selected: boolean;
  editing: boolean;
  tint?: string;
  children: ReactNode;
}) {
  const { setNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id, disabled: { draggable: editing } });
  return (
    <article
      ref={setNodeRef}
      className={`template-rule ${selected ? 'selected' : ''} ${isDragging ? 'dragging' : ''}`}
      data-task-card
      {...cardDragListeners(listeners, editing)}
      style={{
        backgroundColor: tint,
        transform: CSS.Translate.toString(transform),
        transition,
      }}
    >
      {children}
    </article>
  );
}
