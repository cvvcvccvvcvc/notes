import { Check, ChevronDown, Pencil } from 'lucide-react';

import type {
  AppData,
  HistoryItem,
  PeriodReview,
  ReviewPeriodKind,
} from '@/lib/data';
import { minutesLabel, ruDate, ruTime } from '@/lib/date-time';
import { projectTint } from '@/lib/project-category';
import { historyItemDay, reviewPeriodLabel } from '@/lib/review-operations';
import { TaskTextPreview } from '@/lib/task-text';

const archiveTitles = {
  day: 'Дни',
  week: 'Недели',
  month: 'Месяцы',
  year: 'Годы',
};

export type ArchiveKind = 'day' | ReviewPeriodKind;

type ArchiveGroup = { key: string; label: string } & (
  | { type: 'day'; items: HistoryItem[] }
  | { type: 'review'; review: PeriodReview }
);

function archiveGroups(data: AppData, kind: ArchiveKind): ArchiveGroup[] {
  if (kind !== 'day') {
    return (data.reviews ?? [])
      .filter(
        (review) =>
          review.period.kind === kind && review.status === 'completed',
      )
      .sort((left, right) => right.period.key.localeCompare(left.period.key))
      .map((review) => ({
        type: 'review',
        key: `review:${review.id}`,
        label: reviewPeriodLabel(review.period),
        review,
      }));
  }

  const days = new Map<string, HistoryItem[]>();
  for (const item of data.history) {
    const day = historyItemDay(item);
    const items = days.get(day);
    if (items) items.push(item);
    else days.set(day, [item]);
  }
  return [...days]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([day, items]) => ({
      type: 'day',
      key: `day:${day}`,
      label: ruDate.format(new Date(`${day}T12:00:00`)),
      items: items.sort((left, right) => left.finishedAt - right.finishedAt),
    }));
}

export function ReviewArchive({
  data,
  now,
  kind,
  selectKind,
  collapsed,
  togglePeriod,
  editReview,
}: {
  data: AppData;
  now: number;
  kind: ArchiveKind;
  selectKind: (kind: ArchiveKind) => void;
  collapsed: ReadonlySet<string>;
  togglePeriod: (key: string) => void;
  editReview: (id: string) => void;
}) {
  const groups = archiveGroups(data, kind);
  return (
    <section className="reviews-archive">
      <div className="archive-heading">
        <h2>Архив</h2>
        <fieldset className="review-tabs" aria-label="Период архива">
          {(['day', 'week', 'month', 'year'] as const).map((option) => (
            <button
              type="button"
              aria-pressed={kind === option}
              className={kind === option ? 'active' : ''}
              key={option}
              onClick={() => selectKind(option)}
            >
              {archiveTitles[option]}
            </button>
          ))}
        </fieldset>
      </div>
      <div className="archive-periods">
        {groups.length === 0 && (
          <p className="review-empty-copy">
            {kind === 'day'
              ? 'Пока нет завершённых дел.'
              : 'Пока нет подведённых итогов.'}
          </p>
        )}
        {groups.map((group) => {
          const expanded = !collapsed.has(group.key);
          return (
            <section className="archive-period" key={group.key}>
              <header className="archive-period-heading">
                <h3>
                  <button
                    type="button"
                    className="archive-period-toggle"
                    aria-expanded={expanded}
                    onClick={() => togglePeriod(group.key)}
                  >
                    <ChevronDown aria-hidden="true" />
                    <span>{group.label}</span>
                  </button>
                </h3>
                {expanded && group.type === 'review' && (
                  <button
                    className="archive-period-edit"
                    type="button"
                    aria-label={`Редактировать итог за период ${group.label}`}
                    onClick={() => editReview(group.review.id)}
                  >
                    <Pencil aria-hidden="true" /> Редактировать
                  </button>
                )}
              </header>
              {expanded &&
                (group.type === 'day' ? (
                  <ul className="archive-rows">
                    {group.items.map((item) => (
                      <ArchivedTask key={item.id} item={item} now={now} />
                    ))}
                  </ul>
                ) : (
                  <ArchivedReview review={group.review} />
                ))}
            </section>
          );
        })}
      </div>
    </section>
  );
}

function ArchivedTask({ item, now }: { item: HistoryItem; now: number }) {
  const first = item.intervals[0];
  const last = item.intervals.at(-1)?.end ?? item.finishedAt;
  const duration = item.intervals.reduce(
    (total, interval) => total + ((interval.end ?? now) - interval.start),
    0,
  );
  return (
    <li
      className="archive-row archive-task"
      style={{ backgroundColor: projectTint(item.project ?? item) }}
      title={item.project?.title || 'Без проекта'}
    >
      <Check aria-hidden="true" />
      <TaskTextPreview text={item.text} revealDescription />
      <time dateTime={new Date(item.finishedAt).toISOString()}>
        {first
          ? `${ruTime.format(first.start)}–${ruTime.format(last)} · ${minutesLabel(duration)}`
          : ruTime.format(item.finishedAt)}
      </time>
    </li>
  );
}

function ArchivedReview({ review }: { review: PeriodReview }) {
  const results = review.results.filter(
    (result) => result.included && result.text.trim(),
  );
  const hasGoals = review.goalSnapshot.length > 0;
  return (
    <div className="archive-review">
      {hasGoals && (
        <div>
          <h4>Цели</h4>
          <ul className="archive-rows">
            {review.goalSnapshot.map((goal, index) => (
              <li className="archive-row" key={`${index}:${goal}`}>
                {goal}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        {hasGoals && <h4>Итоги</h4>}
        {results.length ? (
          <ul className="archive-rows">
            {results.map((result) => (
              <li className="archive-row" key={result.id}>
                {result.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="review-empty-copy">Итоги не записаны.</p>
        )}
      </div>
    </div>
  );
}
