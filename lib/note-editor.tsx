import { lazy, Suspense } from 'react';
import type { EditorTextHistory } from './editor-text-history';

const MarkdownEditor = lazy(() =>
  import('@/components/markdown-editor').then((module) => ({
    default: module.MarkdownEditor,
  })),
);

export function NoteEditor({
  id,
  value,
  onChange,
  textHistory,
  focusOnMount,
}: {
  id: string;
  value: string;
  onChange: (value: string, textHistory: EditorTextHistory) => void;
  textHistory?: EditorTextHistory;
  focusOnMount: boolean;
}) {
  return (
    <div className="note-content-shell">
      <Suspense fallback={<div className="note-editor-loading">Загрузка…</div>}>
        <MarkdownEditor
          id={`note-content-editor-${id}`}
          value={value}
          placeholder="Текст заметки"
          ariaLabel="Текст заметки"
          onChange={onChange}
          plainText
          textHistory={textHistory}
          focusOnMount={focusOnMount}
        />
      </Suspense>
    </div>
  );
}
