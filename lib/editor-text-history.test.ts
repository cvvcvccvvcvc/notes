import assert from 'node:assert/strict';
import test from 'node:test';
import { history, redo, undo, undoDepth } from '@codemirror/commands';

import {
  captureEditorTextHistory,
  editorStateWithHistory,
} from './editor-text-history';

void test('a cleared note can undo and redo across editor sessions', () => {
  const extensions = [history()];
  const original = 'Сохранённый текст';
  const initial = editorStateWithHistory({ doc: original, extensions });
  const cleared = initial.update({
    changes: { from: 0, to: original.length },
  }).state;
  const saved = structuredClone(captureEditorTextHistory(cleared));
  let state = editorStateWithHistory({ doc: '', extensions }, saved);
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

  state = editorStateWithHistory(
    { doc: original, extensions },
    captureEditorTextHistory(state),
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
      editorStateWithHistory(
        { doc: 'Текст с другого устройства', extensions },
        saved,
      ),
    ),
    0,
  );
});
