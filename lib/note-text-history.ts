import { historyField } from '@codemirror/commands';
import { EditorState, type EditorStateConfig } from '@codemirror/state';

export type NoteTextHistory = {
  doc: string;
  selection: unknown;
  history: unknown;
};

const fields = { history: historyField };

export function captureNoteTextHistory(state: EditorState): NoteTextHistory {
  return state.toJSON(fields);
}

export function noteEditorState(
  config: EditorStateConfig & { doc: string },
  saved?: NoteTextHistory,
) {
  if (saved?.doc === config.doc) {
    try {
      return EditorState.fromJSON(saved, config, fields);
    } catch {
      // The note text remains the source of truth if saved editor state is invalid.
    }
  }
  return EditorState.create(config);
}
