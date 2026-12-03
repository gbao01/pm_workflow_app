import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { createTestDb } from '../helpers/db';
import type { Db } from '@/db/client';
import { projects } from '@/db/schema';
import type { Project } from '@/db/schema';
import * as repo from '@/db/repo';
import type { BacklogIssue } from '@/backlog/types';
import type { Deps } from '@/jobs/deps';
import { buildDigest, collectProjectDaily, type DailyReportData } from '@/domain/report';

const DATE = '2026-12-03';

function issue(p: Partial<BacklogIssue> & { issueKey: string }): BacklogIssue {
  return {
    id: 1, summary: 'Việc', dueDate: '2026-12-01', statusId: 1, statusName: 'Open',
    assigneeId: 7, assigneeName: 'An', updated: '2026-11-25T00:00:00Z', milestones: [], ...p,
  };
}

let db: Db;
let project: Project;
let open: BacklogIssue[];
let done: BacklogIssue[];
let calls: { statusIds?: number[]; updatedSince?: string }[];

function deps(): Deps {
  return {
    db,
    now: () => new Date('2026-12-03T10:00:00Z'),
    chat: { postToSpace: async () => {}, postToUserDm: async () => {} },
    backlog: () => ({
      listIssues: async (q) => {
        calls.push(q);
        return q.updatedSince ? done : open;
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
  open = [];
  done = [];
  calls = [];
  await repo.updateSettings(db, { backlogSpaceUrl: 'https://x.backlog.com', backlogApiKey: 'k' });
  [project] = await db
    .insert(projects)
    .values({
      backlogProjectKey: 'A', backlogProjectId: 100, name: 'Alpha', chatSpaceName: 'spaces/A',
      statusMap: { '1': 'open', '2': 'done', '3': 'closed' },
    })
    .returning();
});

describe('collectProjectDaily', () => {
  const remind = (attempt = 1) =>
    repo.insertReminders(db, [
      { projectId: project.id, issueKey: 'A-1', date: DATE, attempt, sentAt: new Date('2026-12-03T09:00:00Z'), assigneeId: 7 },
    ]);

  it('silent when not updated since reminder', async () => {
    open = [issue({ issueKey: 'A-1', updated: '2026-12-03T08:00:00Z' })];
    await remind(2);
    const r = await collectProjectDaily(deps(), project, DATE);
    expect(r.ok).toBe(true);
    expect(r.overdue).toHaveLength(1);
    expect(r.silent).toEqual([{ issueKey: 'A-1', summary: 'Việc', assigneeName: 'An', attempt: 2 }]);
  });

  it('not silent when updated after reminder', async () => {
    open = [issue({ issueKey: 'A-1', updated: '2026-12-03T10:00:00Z' })];
    await remind();
    const r = await collectProjectDaily(deps(), project, DATE);
    expect(r.silent).toEqual([]);
  });

  it('milestone within 7 days with 2 overdue counts; 10 days away excluded', async () => {
    const near = { id: 1, name: 'M1', releaseDueDate: '2026-12-08' };
    const far = { id: 2, name: 'M2', releaseDueDate: '2026-12-13' };
    open = [
      issue({ issueKey: 'A-1', milestones: [near, far] }),
      issue({ issueKey: 'A-2', milestones: [near] }),
      issue({ issueKey: 'A-3', milestones: [{ id: 3, name: 'M3', releaseDueDate: null }] }),
    ];
    const r = await collectProjectDaily(deps(), project, DATE);
    expect(r.milestoneRisks).toEqual([{ milestone: 'M1', releaseDueDate: '2026-12-08', overdueCount: 2 }]);
  });

  it('doneToday queries done+closed with updatedSince', async () => {
    done = [issue({ issueKey: 'A-9', statusId: 2 })];
    const r = await collectProjectDaily(deps(), project, DATE);
    expect(r.doneToday.map((d) => d.issueKey)).toEqual(['A-9']);
    expect(calls[1]).toEqual({ projectId: 100, statusIds: [2, 3], updatedSince: DATE });
  });

  it('no done/closed statuses -> no listIssues call for done', async () => {
    const [p2] = await db
      .insert(projects)
      .values({ backlogProjectKey: 'B', backlogProjectId: 200, name: 'B', chatSpaceName: 's', statusMap: { '1': 'open' } })
      .returning();
    const r = await collectProjectDaily(deps(), p2, DATE);
    expect(r.ok).toBe(true);
    expect(r.doneToday).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it('no open statuses -> ok:false', async () => {
    const [p2] = await db
      .insert(projects)
      .values({ backlogProjectKey: 'B', backlogProjectId: 200, name: 'B', chatSpaceName: 's', statusMap: { '2': 'done' } })
      .returning();
    const r = await collectProjectDaily(deps(), p2, DATE);
    expect(r.ok).toBe(false);
    expect(r.error).toBe('Chưa có trạng thái nào thuộc nhóm "mở" trong ánh xạ trạng thái');
    expect(calls).toHaveLength(0);
  });
});

describe('buildDigest', () => {
  const base = { doneToday: [], overdue: [], silent: [], milestoneRisks: [] };
  const item = { issueKey: 'A-1', summary: 's', assigneeName: null };
  it('exact format with ok + failed project, no ai summary', () => {
    const data: DailyReportData = {
      date: DATE,
      aiSummary: null,
      projects: [
        {
          ...base, projectKey: 'A', projectName: 'Alpha', ok: true,
          doneToday: [item, item], overdue: [{ ...item, daysLate: 2 }],
          silent: [{ issueKey: 'A-1', summary: 's', assigneeName: null, attempt: 1 }],
        },
        { ...base, projectKey: 'B', projectName: 'Beta', ok: false, error: 'boom' },
      ],
    };
    expect(buildDigest(data, 'https://app.test')).toBe(
      [
        '📊 *Báo cáo cuối ngày 03/12*',
        '✅ 2 xong · ⚠️ 1 trễ · 🔕 1 chưa phản hồi',
        '',
        '*Alpha*: ✅ 2 · ⚠️ 1 · 🔕 1',
        '❗ *Beta*: lỗi — boom',
        'Chi tiết: https://app.test/reports/2026-12-03',
      ].join('\n'),
    );
  });
  it('adds morning-failure line after the project line', () => {
    const data: DailyReportData = {
      date: DATE,
      aiSummary: null,
      projects: [
        { ...base, projectKey: 'A', projectName: 'Alpha', ok: true, morningError: 'chat down' },
        { ...base, projectKey: 'B', projectName: 'Beta', ok: false, error: 'boom', morningError: 'x' },
      ],
    };
    expect(buildDigest(data, 'https://app.test')).toBe(
      [
        '📊 *Báo cáo cuối ngày 03/12*',
        '✅ 0 xong · ⚠️ 0 trễ · 🔕 0 chưa phản hồi',
        '',
        '*Alpha*: ✅ 0 · ⚠️ 0 · 🔕 0',
        '❗ *Alpha*: nhắc sáng lỗi — chat down',
        '❗ *Beta*: lỗi — boom',
        '❗ *Beta*: nhắc sáng lỗi — x',
        'Chi tiết: https://app.test/reports/2026-12-03',
      ].join('\n'),
    );
  });
  it('includes ai summary block', () => {
    const out = buildDigest({ date: DATE, aiSummary: '- rủi ro', projects: [] }, 'https://a');
    expect(out).toBe(
      '📊 *Báo cáo cuối ngày 03/12*\n✅ 0 xong · ⚠️ 0 trễ · 🔕 0 chưa phản hồi\n\n- rủi ro\n\nChi tiết: https://a/reports/2026-12-03',
    );
  });
});
