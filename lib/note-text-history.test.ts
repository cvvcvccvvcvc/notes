import assert from 'node:assert/strict';
import test from 'node:test';
import { history, redo, undo, undoDepth } from '@codemirror/commands';

import { captureNoteTextHistory, noteEditorState } from './note-text-history';

void test('a cleared note can undo and redo across editor sessions', () => {
  const extensions = [history()];
  const original = 'Сохранённый текст';
  const initial = noteEditorState({ doc: original, extensions });
  const cleared = initial.update({
    changes: { from: 0, to: original.length },
  }).state;
  const saved = structuredClone(captureNoteTextHistory(cleared));
  let state = noteEditorState({ doc: '', extensions }, saved);
  assert.equal(
    undo({
      state,
      dispatch: (transaction) => {
        state = transaction.state;
      },
    }),
    true,
  );
  assert.equal(state.doc.toString(), original);

  state = noteEditorState(
    { doc: original, extensions },
    captureNoteTextHistory(state),
  );
  assert.equal(
    redo({
      state,
      dispatch: (transaction) => {
        state = transaction.state;
      },
    }),
    true,
  );
  assert.equal(state.doc.toString(), '');
  assert.equal(
    undoDepth(
      noteEditorState({ doc: 'Текст с другого устройства', extensions }, saved),
    ),
    0,
  );
});
