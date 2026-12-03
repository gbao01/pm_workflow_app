import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { createTestDb } from '../helpers/db';
import type { Db } from '@/db/client';
import { cronRuns, projects } from '@/db/schema';
import * as repo from '@/db/repo';
import { BacklogError } from '@/backlog/client';
import type { BacklogIssue } from '@/backlog/types';
import type { Deps } from '@/jobs/deps';
import { runMorning } from '@/jobs/morning';

const DATE = '2026-12-03';
const NOW = new Date('2026-12-03T02:00:00Z');

function issue(p: Partial<BacklogIssue> & { issueKey: string }): BacklogIssue {
  return {
    id: 1,
    summary: 'Việc',
    dueDate: '2026-12-01',
    statusId: 1,
    statusName: 'Open',
    assigneeId: 7,
    assigneeName: 'An',
    updated: '2026-11-25T00:00:00Z',
    milestones: [],
    ...p,
  };
}

let db: Db;
let posts: { space: string; text: string }[];
let issuesByProject: Record<number, BacklogIssue[] | Error>;
let projA: number;
let projB: number;

function deps(): Deps {
  return {
    db,
    now: () => NOW,
    chat: {
      postToSpace: async (space, text) => {
        posts.push({ space, text });
      },
      postToUserDm: async () => {},
    },
    backlog: () => ({
      listIssues: async ({ projectId }) => {
        const r = issuesByProject[projectId];
        if (r instanceof Error) throw r;
        return r ?? [];
      },
      listStatuses: async () => [],
      getProject: async () => ({ id: 0, name: '' }),
      listProjectUsers: async () => [],
    }),
  };
}

beforeAll(() => {
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
});
beforeEach(async () => {
  db = await createTestDb();
  posts = [];
  issuesByProject = {};
  await repo.updateSettings(db, { backlogSpaceUrl: 'https://x.backlog.com', backlogApiKey: 'k' });
  const statusMap = { '1': 'open', '2': 'done' } as const;
  const [a, b] = await db
    .insert(projects)
    .values([
      { backlogProjectKey: 'A', backlogProjectId: 100, name: 'Alpha', chatSpaceName: 'spaces/A', statusMap },
      { backlogProjectKey: 'B', backlogProjectId: 200, name: 'Beta', chatSpaceName: 'spaces/B', statusMap },
    ])
    .returning();
  projA = a.id;
  projB = b.id;
});

describe('runMorning', () => {
  it('failure in project A does not block B', async () => {
    issuesByProject[100] = new BacklogError(401, '/x');
    issuesByProject[200] = [issue({ issueKey: 'B-1' })];
    const res = await runMorning(deps(), DATE);
    expect(res.find((r) => r.projectKey === 'A')?.status).toBe('failed');
    expect(res.find((r) => r.projectKey === 'B')?.status).toBe('sent');
    expect(posts).toHaveLength(1);
    expect(posts[0].space).toBe('spaces/B');
    expect(await repo.remindersOn(db, projB, DATE)).toHaveLength(1);
    expect(await repo.remindersOn(db, projA, DATE)).toHaveLength(0);
  });

  it('second run same day: B skipped, no extra post', async () => {
    issuesByProject[100] = [];
    issuesByProject[200] = [issue({ issueKey: 'B-1' })];
    await runMorning(deps(), DATE);
    const res = await runMorning(deps(), DATE);
    expect(res.find((r) => r.projectKey === 'B')?.status).toBe('skipped');
    expect(posts).toHaveLength(1);
  });

  it('overdue with yesterday reminder and no update -> attempt 2', async () => {
    issuesByProject[100] = [];
    issuesByProject[200] = [issue({ issueKey: 'B-1', updated: '2026-11-25T00:00:00Z' })];
    await repo.insertReminders(db, [
      { projectId: projB, issueKey: 'B-1', date: '2026-12-02', attempt: 1, sentAt: new Date('2026-12-02T02:00:00Z'), assigneeId: 7 },
    ]);
    await runMorning(deps(), DATE);
    expect(posts[0].text).toContain('(nhắc lần 2)');
    const rows = await repo.remindersOn(db, projB, DATE);
    expect(rows.map((r) => r.attempt)).toEqual([2]);
    expect(rows[0].assigneeId).toBe(7);
  });

  it('dueToday is always attempt 1', async () => {
    issuesByProject[100] = [];
    issuesByProject[200] = [issue({ issueKey: 'B-2', dueDate: DATE })];
    await repo.insertReminders(db, [
      { projectId: projB, issueKey: 'B-2', date: '2026-12-02', attempt: 3, sentAt: new Date('2026-12-02T02:00:00Z'), assigneeId: 7 },
    ]);
    await runMorning(deps(), DATE);
    expect((await repo.remindersOn(db, projB, DATE)).map((r) => r.attempt)).toEqual([1]);
  });

  it('nothing to remind -> empty, no post, cron success', async () => {
    issuesByProject[100] = [];
    issuesByProject[200] = [issue({ issueKey: 'B-3', dueDate: '2026-12-10' })];
    const res = await runMorning(deps(), DATE);
    expect(res.map((r) => r.status)).toEqual(['empty', 'empty']);
    expect(posts).toHaveLength(0);
    const runs = await db.select().from(cronRuns);
    expect(runs.map((r) => r.status)).toEqual(['success', 'success']);
  });

  it('chat failure -> failed, no reminders', async () => {
    issuesByProject[100] = [];
    issuesByProject[200] = [issue({ issueKey: 'B-1' })];
    const d = deps();
    d.chat = { postToSpace: async () => { throw new Error('chat down'); }, postToUserDm: async () => {} };
    const res = await runMorning(d, DATE);
    expect(res.find((r) => r.projectKey === 'B')).toMatchObject({ status: 'failed', error: 'chat down' });
    expect(await repo.remindersOn(db, projB, DATE)).toHaveLength(0);
  });

  it('missing API key -> all failed, recorded in cron_runs', async () => {
    await db.update((await import('@/db/schema')).settings).set({ backlogApiKeyEnc: null });
    const res = await runMorning(deps(), DATE);
    expect(res.map((r) => [r.status, r.error])).toEqual([
      ['failed', 'Chưa cấu hình Backlog API key'],
      ['failed', 'Chưa cấu hình Backlog API key'],
    ]);
    const runs = await db.select().from(cronRuns);
    expect(runs.every((r) => r.status === 'failed' && r.error === 'Chưa cấu hình Backlog API key')).toBe(true);
  });

  it('no open statuses in map -> failed, listIssues not called, no post', async () => {
    await db.update(projects).set({ statusMap: { '1': 'closed' } }).where(eq(projects.id, projB));
    issuesByProject[100] = [];
    issuesByProject[200] = [issue({ issueKey: 'B-1' })];
    const d = deps();
    const calls: number[] = [];
    const inner = d.backlog;
    d.backlog = (k, u) => ({
      ...inner(k, u),
      listIssues: async (q) => {
        calls.push(q.projectId);
        return inner(k, u).listIssues(q);
      },
    });
    const res = await runMorning(d, DATE);
    expect(res.find((r) => r.projectKey === 'B')).toMatchObject({
      status: 'failed',
      error: 'Chưa có trạng thái nào thuộc nhóm "mở" trong ánh xạ trạng thái',
    });
    expect(calls).not.toContain(200);
    expect(posts).toHaveLength(0);
    const run = (await db.select().from(cronRuns)).find((r) => r.scope === 'B');
    expect(run?.status).toBe('failed');
  });

  it('reminders only for lines shown in the (capped) message', async () => {
    issuesByProject[100] = [];
    issuesByProject[200] = Array.from({ length: 7 }, (_, i) => issue({ issueKey: `B-${i + 1}` }));
    await runMorning(deps(), DATE);
    expect(posts[0].text).toContain('• …và 2 việc khác');
    const rows = await repo.remindersOn(db, projB, DATE);
    expect(rows.map((r) => r.issueKey)).toEqual(['B-1', 'B-2', 'B-3', 'B-4', 'B-5']);
  });
});
