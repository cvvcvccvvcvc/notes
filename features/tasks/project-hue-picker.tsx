import { Popover } from '@base-ui/react/popover';
import { Palette } from 'lucide-react';

import type { TaskGroup } from '@/lib/data';
import { projectTint } from '@/lib/project-category';

const legacyHues = { blue: 201, yellow: 45, purple: 275, rose: 343 };

export function ProjectHuePicker({
  project,
  onChange,
}: {
  project: TaskGroup;
  onChange: (hue?: number) => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        className="more-button project-menu-button"
        aria-label="Цвет проекта"
        title="Цвет проекта"
      >
        <Palette />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={6} className="z-50">
          <Popover.Popup className="project-hue-picker">
            <input
              type="range"
              min="0"
              max="359"
              value={
                project.pastelHue ??
                (project.color ? legacyHues[project.color] : 0)
              }
              aria-label="Оттенок проекта"
              onChange={(event) => onChange(event.target.valueAsNumber)}
            />
            <button type="button" onClick={() => onChange(undefined)}>
              <span
                className="project-swatch"
                style={{ backgroundColor: projectTint(project) }}
              />
              Без цвета
            </button>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
