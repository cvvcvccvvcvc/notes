import { Check, X } from 'lucide-react';

export function TaskQuickActions({
  disabled,
  onFinish,
  onDiscard,
}: {
  disabled: boolean;
  onFinish: () => void;
  onDiscard: () => void;
}) {
  return (
    <>
      <button
        type="button"
        data-no-drag
        className="quick-action quick-finish"
        aria-label="Завершить дело"
        title="Завершить дело"
        disabled={disabled}
        onPointerDown={(event) => event.preventDefault()}
        onClick={onFinish}
      >
        <Check aria-hidden="true" />
      </button>
      <button
        type="button"
        data-no-drag
        className="quick-action quick-discard"
        aria-label="Удалить дело без истории"
        title="Удалить дело без истории"
        disabled={disabled}
        onPointerDown={(event) => event.preventDefault()}
        onClick={onDiscard}
      >
        <X aria-hidden="true" />
      </button>
    </>
  );
}
