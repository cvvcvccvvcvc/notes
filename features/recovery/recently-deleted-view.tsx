import { RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ruTime } from '@/lib/date-time';
import type { RecentDeletion } from '@/lib/recent-deletions';
import { splitTaskText } from '@/lib/task-text';

function deletionLabel(entry: RecentDeletion) {
  if (entry.kind === 'note')
    return (
      entry.note.title.trim() ||
      entry.note.content.trim().split('\n')[0] ||
      'Заметка без названия'
    );
  if (entry.kind === 'project')
    return entry.project.title || 'Проект без названия';
  return splitTaskText(entry.task.text).title;
}

export function RecentlyDeletedView({
  entries,
  restore,
}: {
  entries: RecentDeletion[];
  restore: (entry: RecentDeletion) => void;
}) {
  return (
    <section className="recently-deleted-page">
      <div className="page-heading">
        <h1>Недавно удалённое</h1>
      </div>
      {entries.length === 0 ? (
        <p>За последний час ничего не удалено.</p>
      ) : (
        <ul className="recently-deleted-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <div>
                <strong>{deletionLabel(entry)}</strong>
                <small>
                  {entry.kind === 'note'
                    ? 'Заметка'
                    : entry.kind === 'project'
                      ? 'Проект'
                      : 'Дело'}
                  {' · '}
                  {ruTime.format(entry.deletedAt)}
                </small>
              </div>
              <Button variant="ghost" onClick={() => restore(entry)}>
                <RotateCcw /> Вернуть
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
