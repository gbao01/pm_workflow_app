import type { DailyReportData } from '@/domain/report';

/** Keep only one project's section (the AI summary is unchanged). */
export function filterReport(data: DailyReportData, projectKey?: string): DailyReportData {
  if (!projectKey) return data;
  return { ...data, projects: data.projects.filter((p) => p.projectKey === projectKey) };
}
