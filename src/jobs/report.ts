import * as repo from '@/db/repo';
import { env } from '@/lib/env';
import { buildDigest, collectProjectDaily, type DailyReportData, type ProjectDaily } from '@/domain/report';
import type { Deps } from '@/jobs/deps';

const SCOPE = 'digest';
const SLOT = 'report';

export async function runReport(
  deps: Deps,
  date: string,
  summarize: (d: DailyReportData) => Promise<string | null>,
): Promise<'sent' | 'skipped' | 'failed'> {
  const { db } = deps;
  if (!(await repo.claimRun(db, SCOPE, SLOT, date, deps.now()))) return 'skipped';
  try {
    const projects = await repo.listEnabledProjects(db);
    const results: ProjectDaily[] = [];
    for (const project of projects) {
      try {
        results.push(await collectProjectDaily(deps, project, date));
      } catch (err) {
        results.push({
          projectKey: project.backlogProjectKey,
          projectName: project.name,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          doneToday: [],
          overdue: [],
          silent: [],
          milestoneRisks: [],
        });
      }
    }
    const data: DailyReportData = { date, projects: results, aiSummary: null };
    try {
      data.aiSummary = await summarize(data);
    } catch {
      data.aiSummary = null;
    }
    const digest = buildDigest(data, env.APP_URL);
    await repo.saveReport(db, date, digest, data);
    const settings = await repo.getSettings(db);
    await deps.chat.postToUserDm(settings.pmChatUserId ?? 'users/' + env.PM_EMAIL, digest);
    await repo.finishRun(db, SCOPE, SLOT, date, true);
    return 'sent';
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    try {
      await repo.finishRun(db, SCOPE, SLOT, date, false, message);
    } catch {
      /* keep original error */
    }
    return 'failed';
  }
}
