import * as repo from '@/db/repo';
import { statusIdsIn } from '@/domain/status';
import { classifyOpenIssues, nextAttempt } from '@/domain/classify';
import { composeMorningMessage, type ReminderLine } from '@/domain/morning-message';
import type { Deps } from '@/jobs/deps';

export interface ProjectRunResult {
  projectKey: string;
  status: 'sent' | 'empty' | 'skipped' | 'failed';
  error?: string;
}

const SLOT = 'morning';
const NO_OPEN_STATUS = 'Chưa có trạng thái nào thuộc nhóm "mở" trong ánh xạ trạng thái';
const NO_KEY = 'Chưa cấu hình Backlog API key';

export async function runMorning(deps: Deps, date: string): Promise<ProjectRunResult[]> {
  const { db } = deps;
  const projects = await repo.listEnabledProjects(db);
  const results: ProjectRunResult[] = [];
  if (projects.length === 0) return results;

  let apiKey: string | null = null;
  let baseUrl = '';
  let members = new Map();
  let setupError: string | null = null;
  try {
    apiKey = await repo.getBacklogApiKey(db);
    baseUrl = (await repo.getSettings(db)).backlogSpaceUrl;
    members = await repo.listMembers(db);
    if (!apiKey) setupError = NO_KEY;
  } catch (err) {
    setupError = err instanceof Error ? err.message : String(err);
  }

  for (const project of projects) {
    const key = project.backlogProjectKey;
    if (!(await repo.claimRun(db, key, SLOT, date, deps.now()))) {
      results.push({ projectKey: key, status: 'skipped' });
      continue;
    }
    try {
      if (setupError !== null || apiKey === null) throw new Error(setupError ?? NO_KEY);
      const backlog = deps.backlog(apiKey, baseUrl);
      const openIds = statusIdsIn(project.statusMap, 'open');
      if (openIds.length === 0) throw new Error(NO_OPEN_STATUS);
      const issues = await backlog.listIssues({
        projectId: project.backlogProjectId,
        statusIds: openIds,
      });
      const lines: ReminderLine[] = [];
      for (const item of classifyOpenIssues(issues, date)) {
        let attempt = 1;
        if (item.kind === 'overdue') {
          const prev = await repo.lastReminder(db, project.id, item.issue.issueKey);
          attempt = nextAttempt(prev, new Date(item.issue.updated));
        }
        lines.push({ item, attempt });
      }
      const msg = composeMorningMessage({ projectName: project.name, today: date, lines, members });
      if (msg === null) {
        await repo.finishRun(db, key, SLOT, date, true);
        results.push({ projectKey: key, status: 'empty' });
        continue;
      }
      await deps.chat.postToSpace(project.chatSpaceName, msg.text);
      await repo.insertReminders(
        db,
        // Only lines actually shown count as a reminder ("nhắc lần N").
        msg.shown.map((l) => ({
          projectId: project.id,
          issueKey: l.item.issue.issueKey,
          date,
          attempt: l.attempt,
          sentAt: deps.now(),
          assigneeId: l.item.issue.assigneeId,
        })),
      );
      await repo.finishRun(db, key, SLOT, date, true);
      results.push({ projectKey: key, status: 'sent' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      try {
        await repo.finishRun(db, key, SLOT, date, false, message);
      } catch {
        /* keep the original error */
      }
      results.push({ projectKey: key, status: 'failed', error: message });
    }
  }
  return results;
}
