import {
  history,
  historyKeymap,
  defaultKeymap,
  undo,
  redo,
  undoDepth,
  redoDepth,
} from '@codemirror/commands';
import { Undo2, Redo2 } from 'lucide-react';
import { markdown } from '@codemirror/lang-markdown';
import { syntaxHighlighting, syntaxTree } from '@codemirror/language';
import {
  Annotation,
  EditorState,
  Transaction,
  type Range,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  keymap,
  placeholder,
  showTooltip,
  ViewPlugin,
  type DecorationSet,
  type Tooltip,
  type ViewUpdate,
} from '@codemirror/view';
import { classHighlighter } from '@lezer/highlight';
import { useEffect, useRef, useState } from 'react';
import {
  captureNoteTextHistory,
  noteEditorState,
  type NoteTextHistory,
} from '@/lib/note-text-history';
import { noteLinkRanges } from '@/lib/note-links';

const externalChange = Annotation.define<boolean>();
const concealedNodes = new Set([
  'CodeMark',
  'EmphasisMark',
  'HeaderMark',
  'LinkMark',
  'StrikethroughMark',
  'URL',
]);
type EditorLink = { from: number; to: number; url: string };

function safeWebUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function parsedLinkAt(state: EditorState, position: number) {
  for (const side of [-1, 1] as const) {
    const resolved = syntaxTree(state).resolveInner(position, side);
    let node: typeof resolved | null = resolved;
    while (node) {
      if (node.name === 'Link' || node.name === 'Autolink') {
        for (let child = node.firstChild; child; child = child.nextSibling) {
          if (child.name !== 'URL') continue;
          const url = safeWebUrl(state.sliceDoc(child.from, child.to));
          if (url) return { from: node.from, to: node.to, url };
        }
      }
      node = node.parent;
    }
  }
  return null;
}

function bareLinkAt(state: EditorState, position: number) {
  const line = state.doc.lineAt(position);
  for (const link of noteLinkRanges(line.text)) {
    const from = line.from + link.from;
    const to = line.from + link.to;
    if (position >= from && position <= to) return { from, to, url: link.url };
  }
  return null;
}

function linkAt(state: EditorState): EditorLink | null {
  const selection = state.selection.main;
  if (!selection.empty) return null;
  return (
    parsedLinkAt(state, selection.head) ?? bareLinkAt(state, selection.head)
  );
}

function openLinkTooltip(link: EditorLink): Tooltip {
  return {
    pos: link.from,
    end: link.to,
    arrow: true,
    create() {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cm-link-tooltip';
      button.textContent = 'Открыть ссылку ↗';
      button.setAttribute('aria-label', 'Открыть ссылку в новой вкладке');
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        window.open(link.url, '_blank', 'noopener,noreferrer');
      });
      return { dom: button };
    },
  };
}

const selectedLinkTooltip = showTooltip.compute(
  ['doc', 'selection'],
  (state) => {
    const link = linkAt(state);
    return link ? openLinkTooltip(link) : null;
  },
);

function markdownDecorations(view: EditorView) {
  const activeLines = view.state.selection.ranges.map((range) => ({
    from: view.state.doc.lineAt(range.from).from,
    to: view.state.doc.lineAt(range.to).to,
  }));
  const ranges: Range<Decoration>[] = [];
  const parsedUrls: Array<{ from: number; to: number }> = [];

  syntaxTree(view.state).iterate({
    enter(node) {
      if (node.name === 'URL')
        parsedUrls.push({ from: node.from, to: node.to });
      if (
        concealedNodes.has(node.name) &&
        !(node.name === 'URL' && node.matchContext(['Autolink'])) &&
        !activeLines.some(
          (line) => node.from <= line.to && node.to >= line.from,
        )
      )
        ranges.push(Decoration.replace({}).range(node.from, node.to));
    },
  });

  for (const visible of view.visibleRanges) {
    const text = view.state.sliceDoc(visible.from, visible.to);
    for (const link of noteLinkRanges(text)) {
      const from = visible.from + link.from;
      const to = visible.from + link.to;
      if (
        from === to ||
        parsedUrls.some((url) => from < url.to && to > url.from)
      )
        continue;
      ranges.push(Decoration.mark({ class: 'cm-bare-link' }).range(from, to));
    }
  }

  return Decoration.set(ranges, true);
}

const concealInactiveMarkdown = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = markdownDecorations(view);
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged)
        this.decorations = markdownDecorations(update.view);
    }
  },
  { decorations: (value) => value.decorations },
);

const decoratePlainLinks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = this.collect(view);
    }

    collect(view: EditorView) {
      return Decoration.set(
        noteLinkRanges(view.state.doc.toString()).map((link) =>
          Decoration.mark({ class: 'cm-bare-link' }).range(link.from, link.to),
        ),
      );
    }

    update(update: ViewUpdate) {
      if (update.docChanged) this.decorations = this.collect(update.view);
    }
  },
  { decorations: (value) => value.decorations },
);

export function MarkdownEditor({
  id,
  value,
  placeholder: placeholderText,
  ariaLabel,
  onChange,
  plainText = false,
  textHistory,
  focusOnMount = false,
}: {
  id: string;
  value: string;
  placeholder: string;
  ariaLabel: string;
  onChange: (value: string, textHistory?: NoteTextHistory) => void;
  plainText?: boolean;
  textHistory?: NoteTextHistory;
  focusOnMount?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const resetNoteRef = useRef<((doc: string) => void) | null>(null);
  const onChangeRef = useRef(onChange);
  const initialValueRef = useRef(value);
  const initialFocusRef = useRef(focusOnMount);
  const initialHistoryRef = useRef(textHistory);
  const [undoAvailable, setUndoAvailable] = useState(false);
  const [redoAvailable, setRedoAvailable] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!containerRef.current) return;
    function updateUndoButtons(state: EditorState) {
      if (!plainText) return;
      setUndoAvailable(undoDepth(state) > 0);
      setRedoAvailable(redoDepth(state) > 0);
    }
    const extensions = [
      plainText ? history({ minDepth: 40 }) : history(),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      ...(plainText
        ? [decoratePlainLinks]
        : [
            markdown(),
            syntaxHighlighting(classHighlighter),
            concealInactiveMarkdown,
          ]),
      selectedLinkTooltip,
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({
        'aria-label': ariaLabel,
        'aria-multiline': 'true',
        spellcheck: 'true',
      }),
      placeholder(placeholderText),
      EditorState.tabSize.of(4),
      EditorView.updateListener.of((update) => {
        if (
          update.docChanged &&
          !update.transactions.some((transaction) =>
            transaction.annotation(externalChange),
          )
        ) {
          updateUndoButtons(update.state);
          onChangeRef.current(
            update.state.doc.toString(),
            plainText ? captureNoteTextHistory(update.state) : undefined,
          );
        }
      }),
    ];
    const state = noteEditorState(
      { doc: initialValueRef.current, extensions },
      initialHistoryRef.current,
    );
    const view = new EditorView({ parent: containerRef.current, state });
    resetNoteRef.current = (doc) => {
      view.setState(noteEditorState({ doc, extensions }));
      updateUndoButtons(view.state);
    };
    updateUndoButtons(state);
    viewRef.current = view;
    const focusFrame = initialFocusRef.current
      ? requestAnimationFrame(() => view.focus())
      : null;
    return () => {
      if (focusFrame !== null) cancelAnimationFrame(focusFrame);
      viewRef.current = null;
      resetNoteRef.current = null;
      view.destroy();
    };
  }, [ariaLabel, placeholderText, plainText]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    if (plainText) {
      resetNoteRef.current?.(value);
      return;
    }
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: [
        externalChange.of(true),
        Transaction.addToHistory.of(false),
      ],
    });
  }, [plainText, value]);

  return (
    <>
      <div
        ref={containerRef}
        id={id}
        className={plainText ? 'note-code-editor' : 'markdown-editor'}
      />
      {plainText && (
        <div className="note-history-actions">
          <button
            type="button"
            aria-label="Отменить правку"
            title="Отменить правку"
            disabled={!undoAvailable}
            onClick={() => {
              if (viewRef.current) undo(viewRef.current);
            }}
          >
            <Undo2 aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Повторить правку"
            title="Повторить правку"
            disabled={!redoAvailable}
            onClick={() => {
              if (viewRef.current) redo(viewRef.current);
            }}
          >
            <Redo2 aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
