import { Check, Tag } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { TaskGroup } from '@/lib/data';
import { projectTint } from '@/lib/project-category';

export function ProjectCategoryMenu({
  projects,
  projectId,
  onChange,
  disabled,
}: {
  projects: readonly TaskGroup[];
  projectId?: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
}) {
  const project = projects.find(({ id }) => id === projectId);
  const label = project ? `Проект: ${project.title}` : 'Выбрать проект';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="more-button project-category-button"
        title={label}
        aria-label={label}
        data-no-drag
        disabled={disabled}
      >
        {project ? <ProjectSwatch project={project} /> : <Tag />}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="project-category-menu" align="end">
        {projects.map((option) => (
          <DropdownMenuItem key={option.id} onClick={() => onChange(option.id)}>
            <ProjectSwatch project={option} />
            <span className="project-category-name">
              {option.title || 'Без названия'}
            </span>
            {option.id === projectId && (
              <Check className="project-category-check" />
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onClick={() => onChange(null)}>
          <ProjectSwatch />
          Без проекта
          {!project && <Check className="project-category-check" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ProjectSwatch({ project }: { project?: TaskGroup }) {
  return (
    <span
      className="project-swatch"
      style={{ backgroundColor: projectTint(project) }}
      aria-hidden="true"
    />
  );
}
