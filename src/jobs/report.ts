import * as repo from '@/db/repo';
import { env } from '@/lib/env';
import {
  buildDigest,
  collectProjectDaily,
  type CollectContext,
  type DailyReportData,
  type ProjectDaily,
} from '@/domain/report';
import type { Deps } from '@/jobs/deps';

const SCOPE = 'digest';
const SLOT = 'report';
export const NO_PM_CHAT_USER =
  'Chưa cấu hình PM chat user id — không gửi được báo cáo qua Google Chat';

export async function runReport(
  deps: Deps,
  date: string,
  summarize: (d: DailyReportData) => Promise<string | null>,
): Promise<'sent' | 'skipped' | 'failed'> {
  const { db } = deps;
  if (!(await repo.claimRun(db, SCOPE, SLOT, date, deps.now()))) return 'skipped';
  try {
    const projects = await repo.listEnabledProjects(db);
    // Read shared config once for all projects.
    const settings = await repo.getSettings(db);
    let ctx: CollectContext | Error;
    try {
      ctx = { apiKey: await repo.getBacklogApiKey(db), backlogSpaceUrl: settings.backlogSpaceUrl };
    } catch (err) {
      ctx = err instanceof Error ? err : new Error(String(err));
    }
    const morningErrors = new Map<string, string>();
    for (const r of await repo.listRunsOn(db, date, 'morning')) {
      if (r.status === 'failed') morningErrors.set(r.scope, r.error ?? 'không rõ');
    }

    const results: ProjectDaily[] = [];
    for (const project of projects) {
      let daily: ProjectDaily;
      try {
        if (ctx instanceof Error) throw ctx;
        daily = await collectProjectDaily(deps, project, date, ctx);
      } catch (err) {
        daily = {
          projectKey: project.backlogProjectKey,
          projectName: project.name,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          doneToday: [],
          overdue: [],
          silent: [],
          milestoneRisks: [],
        };
      }
      const morningError = morningErrors.get(project.backlogProjectKey);
      if (morningError !== undefined) daily.morningError = morningError;
      results.push(daily);
    }
    const data: DailyReportData = { date, projects: results, aiSummary: null };
    try {
      data.aiSummary = await summarize(data);
    } catch {
      data.aiSummary = null;
    }
    const digest = buildDigest(data, env.APP_URL);
    await repo.saveReport(db, date, digest, data);
    const pmChatUserId = settings.pmChatUserId?.trim();
    if (!pmChatUserId) {
      await repo.finishRun(db, SCOPE, SLOT, date, false, NO_PM_CHAT_USER);
      return 'failed';
    }
    await deps.chat.postToUserDm(pmChatUserId, digest);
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
