import * as repo from '@/db/repo';
import type { Project } from '@/db/schema';
import { statusIdsIn } from '@/domain/status';
import { classifyOpenIssues } from '@/domain/classify';
import { daysBetween } from '@/lib/time';
import type { Deps } from '@/jobs/deps';

export interface ProjectDaily {
  projectKey: string;
  projectName: string;
  ok: boolean;
  error?: string;
  doneToday: { issueKey: string; summary: string; assigneeName: string | null }[];
  overdue: { issueKey: string; summary: string; assigneeName: string | null; daysLate: number }[];
  /** Overdue, reminded today, not updated since the reminder. */
  silent: { issueKey: string; summary: string; assigneeName: string | null; attempt: number }[];
  /** Milestones due within 7 days that still have overdue tasks. */
  milestoneRisks: { milestone: string; releaseDueDate: string; overdueCount: number }[];
  /** Error of today's morning reminder run for this project, if it failed. */
  morningError?: string;
}

export interface DailyReportData {
  date: string;
  projects: ProjectDaily[];
  aiSummary: string | null;
}

export const NO_OPEN_STATUS = 'Chưa có trạng thái nào thuộc nhóm "mở" trong ánh xạ trạng thái';
export const NO_KEY = 'Chưa cấu hình Backlog API key';

export interface CollectContext {
  apiKey: string | null;
  backlogSpaceUrl: string;
}

export async function collectProjectDaily(
  deps: Deps,
  project: Project,
  date: string,
  ctx?: CollectContext,
): Promise<ProjectDaily> {
  const out: ProjectDaily = {
    projectKey: project.backlogProjectKey,
    projectName: project.name,
    ok: false,
    doneToday: [],
    overdue: [],
    silent: [],
    milestoneRisks: [],
  };
  try {
    const apiKey = ctx ? ctx.apiKey : await repo.getBacklogApiKey(deps.db);
    if (!apiKey) throw new Error(NO_KEY);
    const backlogSpaceUrl = ctx ? ctx.backlogSpaceUrl : (await repo.getSettings(deps.db)).backlogSpaceUrl;
    const backlog = deps.backlog(apiKey, backlogSpaceUrl);

    const openIds = statusIdsIn(project.statusMap, 'open');
    if (openIds.length === 0) throw new Error(NO_OPEN_STATUS);
    const finishedIds = [
      ...statusIdsIn(project.statusMap, 'done'),
      ...statusIdsIn(project.statusMap, 'closed'),
    ];

    const open = await backlog.listIssues({ projectId: project.backlogProjectId, statusIds: openIds });
    const done =
      finishedIds.length === 0
        ? []
        : await backlog.listIssues({
            projectId: project.backlogProjectId,
            statusIds: finishedIds,
            updatedSince: date,
          });

    out.doneToday = done.map((i) => ({
      issueKey: i.issueKey,
      summary: i.summary,
      assigneeName: i.assigneeName,
    }));

    const overdue = classifyOpenIssues(open, date).filter((c) => c.kind === 'overdue');
    out.overdue = overdue.map((c) => ({
      issueKey: c.issue.issueKey,
      summary: c.issue.summary,
      assigneeName: c.issue.assigneeName,
      daysLate: c.daysLate,
    }));

    const reminders = new Map<string, { attempt: number; sentAt: Date }>();
    for (const r of await repo.remindersOn(deps.db, project.id, date)) reminders.set(r.issueKey, r);
    for (const c of overdue) {
      const r = reminders.get(c.issue.issueKey);
      if (r && new Date(c.issue.updated).getTime() <= r.sentAt.getTime()) {
        out.silent.push({
          issueKey: c.issue.issueKey,
          summary: c.issue.summary,
          assigneeName: c.issue.assigneeName,
          attempt: r.attempt,
        });
      }
    }

    const byMilestone = new Map<number, { milestone: string; releaseDueDate: string; overdueCount: number }>();
    for (const c of overdue) {
      for (const m of c.issue.milestones) {
        if (m.releaseDueDate === null) continue;
        const d = daysBetween(date, m.releaseDueDate);
        if (d < 0 || d > 7) continue;
        const cur = byMilestone.get(m.id);
        if (cur) cur.overdueCount += 1;
        else byMilestone.set(m.id, { milestone: m.name, releaseDueDate: m.releaseDueDate, overdueCount: 1 });
      }
    }
    out.milestoneRisks = [...byMilestone.values()];
    out.ok = true;
  } catch (err) {
    out.ok = false;
    out.error = err instanceof Error ? err.message : String(err);
    out.doneToday = [];
    out.overdue = [];
    out.silent = [];
    out.milestoneRisks = [];
  }
  return out;
}

export function buildDigest(data: DailyReportData, appUrl: string): string {
  const [y, m, d] = data.date.split('-');
  void y;
  const okProjects = data.projects.filter((p) => p.ok);
  const sum = (f: (p: ProjectDaily) => number) => okProjects.reduce((s, p) => s + f(p), 0);
  const lines: string[] = [
    `📊 *Báo cáo cuối ngày ${d}/${m}*`,
    `✅ ${sum((p) => p.doneToday.length)} xong · ⚠️ ${sum((p) => p.overdue.length)} trễ · 🔕 ${sum((p) => p.silent.length)} chưa phản hồi`,
    '',
  ];
  if (data.aiSummary) lines.push(data.aiSummary, '');
  for (const p of data.projects) {
    lines.push(
      p.ok
        ? `*${p.projectName}*: ✅ ${p.doneToday.length} · ⚠️ ${p.overdue.length} · 🔕 ${p.silent.length}`
        : `❗ *${p.projectName}*: lỗi — ${p.error ?? 'không rõ'}`,
    );
    if (p.morningError !== undefined) lines.push(`❗ *${p.projectName}*: nhắc sáng lỗi — ${p.morningError}`);
  }
  lines.push(`Chi tiết: ${appUrl}/reports/${data.date}`);
  return lines.join('\n');
}
