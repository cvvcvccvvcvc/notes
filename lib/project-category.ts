import type { HistoryItem, TaskColor, TaskGroup } from './data';

const legacyTints: Record<TaskColor, string> = {
  blue: 'var(--project-blue, #edf6fc)',
  yellow: 'var(--project-yellow, #fff7dc)',
  purple: 'var(--project-purple, #f4eef9)',
  rose: 'var(--project-rose, #faedef)',
};

type ProjectColor = Pick<TaskGroup, 'color' | 'pastelHue'>;
type Categorized = { projectId?: string | null; color?: TaskColor };

export function projectTint(project?: ProjectColor) {
  if (project?.pastelHue !== undefined)
    return `hsl(${project.pastelHue} var(--project-tone, 68% 92%))`;
  return project?.color ? legacyTints[project.color] : undefined;
}

export function categoryTint(
  item: Categorized,
  projects: readonly TaskGroup[],
  container?: TaskGroup,
) {
  if (item.projectId === undefined)
    return container ? projectTint(container) : projectTint(item);
  if (item.projectId === null) return 'var(--card, #fffefb)';
  return projectTint(projects.find((project) => project.id === item.projectId));
}

export function historyCategory(
  item: Categorized,
  projects: readonly TaskGroup[],
): Pick<HistoryItem, 'project' | 'color'> {
  const project = projects.find(({ id }) => id === item.projectId);
  if (project) {
    const { id, title, color, pastelHue } = project;
    return {
      project: {
        id,
        title,
        ...(color ? { color } : {}),
        ...(pastelHue !== undefined ? { pastelHue } : {}),
      },
    };
  }
  return item.projectId === undefined && item.color
    ? { color: item.color }
    : {};
}
