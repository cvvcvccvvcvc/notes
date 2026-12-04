import { Menu } from '@base-ui/react/menu';
import { Check, ChevronDown } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { MonthTemplateRule, MonthTemplateSchedule } from '@/lib/data';
import {
  defaultMonthTemplateSchedule,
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

type Choice<Value> = { value: Value; label: string };
const scheduleKinds: Choice<MonthTemplateSchedule['kind']>[] = [
  { value: 'daily', label: 'Каждый день' },
  { value: 'weekly', label: 'Каждую неделю' },
  { value: 'monthly', label: 'Каждый месяц' },
  { value: 'annual', label: 'Каждый год' },
];
const legacyScheduleKinds: Choice<MonthTemplateSchedule['kind']>[] = [
  ...scheduleKinds,
  { value: 'fortnightly', label: 'Раз в две недели' },
];
const monthChoices = months.map((label, index) => ({
  value: index + 1,
  label,
}));
const days = Array.from({ length: 31 }, (_, index) => ({
  value: index + 1,
  label: String(index + 1),
}));
const monthlyDays = days.map(({ value, label }) => ({
  value,
  label: `${label}-е число`,
}));

export function templateScheduleLabel(schedule: MonthTemplateSchedule) {
  if (schedule.kind === 'daily') return 'каждый день';
  if (schedule.kind === 'weekly') {
    const days = weeklyTemplateDays(schedule);
    if (days.length === 1) return `${weekdays[days[0]]}, каждую неделю`;
    return weekdayOrder
      .filter((day) => days.includes(day))
      .map((day) => shortWeekdays[day])
      .join(', ');
  }
  if (schedule.kind === 'monthly') return `${schedule.day}-е число месяца`;
  if (schedule.kind === 'fortnightly')
    return `раз в две недели · ${schedule.anchorDay}`;
  return `${schedule.day} ${months[schedule.month - 1]} · ежегодно`;
}

function ChoiceMenu<Value extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly Choice<Value>[];
  onChange: (value: Value) => void;
}) {
  const selected = options.find((option) => option.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="template-choice"
        aria-label={`${label}: ${selected?.label ?? value}`}
      >
        {selected?.label ?? value}
        <ChevronDown aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="template-choice-menu">
        <Menu.RadioGroup
          value={String(value)}
          onValueChange={(key) => {
            const option = options.find(({ value }) => String(value) === key);
            if (option && option.value !== value) onChange(option.value);
          }}
        >
          {options.map((option) => (
            <Menu.RadioItem
              key={option.value}
              value={String(option.value)}
              className="template-choice-option"
              closeOnClick
            >
              {option.label}
              <Menu.RadioItemIndicator>
                <Check aria-hidden="true" />
              </Menu.RadioItemIndicator>
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TemplateScheduleFields({
  schedule,
  today,
  update,
}: {
  schedule: MonthTemplateSchedule;
  today: Date;
  update: (change: (rule: MonthTemplateRule) => MonthTemplateRule) => void;
}) {
  const selectedDays =
    schedule.kind === 'weekly' ? weeklyTemplateDays(schedule) : [];
  function changeDay(day: number) {
    update((rule) =>
      rule.schedule.kind === 'monthly' || rule.schedule.kind === 'annual'
        ? { ...rule, schedule: { ...rule.schedule, day } }
        : rule,
    );
  }
  return (
    <div className="template-rule-settings">
      <ChoiceMenu
        label="Повтор"
        value={schedule.kind}
        options={
          schedule.kind === 'fortnightly' ? legacyScheduleKinds : scheduleKinds
        }
        onChange={(kind) =>
          update((rule) => ({
            ...rule,
            schedule: defaultMonthTemplateSchedule(kind, today),
          }))
        }
      />
      {schedule.kind === 'weekly' && (
        <fieldset className="template-weekdays" aria-label="Дни недели">
          {weekdayOrder.map((day) => {
            const active = selectedDays.includes(day);
            return (
              <button
                type="button"
                key={day}
                title={weekdays[day]}
                aria-label={weekdays[day]}
                aria-pressed={active}
                disabled={active && selectedDays.length === 1}
                onClick={() =>
                  update((rule) => {
                    if (rule.schedule.kind !== 'weekly') return rule;
                    const days = weeklyTemplateDays(rule.schedule);
                    const weekdays = days.includes(day)
                      ? days.filter((value) => value !== day)
                      : [...days, day].sort((a, b) => a - b);
                    return weekdays.length
                      ? { ...rule, schedule: { kind: 'weekly', weekdays } }
                      : rule;
                  })
                }
              >
                {shortWeekdays[day]}
              </button>
            );
          })}
        </fieldset>
      )}
      {schedule.kind === 'monthly' && (
        <ChoiceMenu
          label="Число месяца"
          value={schedule.day}
          options={monthlyDays}
          onChange={changeDay}
        />
      )}
      {schedule.kind === 'fortnightly' && (
        <label className="template-date-field">
          <span>от</span>
          <input
            type="date"
            value={schedule.anchorDay}
            aria-label="Опорная дата"
            onChange={(event) => {
              const anchorDay = event.target.value;
              if (!anchorDay) return;
              update((rule) =>
                rule.schedule.kind === 'fortnightly'
                  ? { ...rule, schedule: { kind: 'fortnightly', anchorDay } }
                  : rule,
              );
            }}
          />
        </label>
      )}
      {schedule.kind === 'annual' && (
        <>
          <ChoiceMenu
            label="День месяца"
            value={schedule.day}
            options={days}
            onChange={changeDay}
          />
          <ChoiceMenu
            label="Месяц"
            value={schedule.month}
            options={monthChoices}
            onChange={(month) =>
              update((rule) =>
                rule.schedule.kind === 'annual'
                  ? { ...rule, schedule: { ...rule.schedule, month } }
                  : rule,
              )
            }
          />
        </>
      )}
    </div>
  );
}
