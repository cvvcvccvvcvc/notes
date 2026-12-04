import { historyField } from '@codemirror/commands';
import { EditorState, type EditorStateConfig } from '@codemirror/state';

export type EditorTextHistory = {
  doc: string;
  selection: unknown;
  history: unknown;
};

const fields = { history: historyField };

export function captureEditorTextHistory(
  state: EditorState,
): EditorTextHistory {
  return state.toJSON(fields);
}

export function editorStateWithHistory(
  config: EditorStateConfig & { doc: string },
  saved?: EditorTextHistory,
) {
  if (saved?.doc === config.doc) {
    try {
      return EditorState.fromJSON(saved, config, fields);
    } catch {
      // The current text remains the source of truth if the saved editor state is invalid.
    }
  }
  return EditorState.create(config);
}
