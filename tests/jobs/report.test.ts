import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { createTestDb } from '../helpers/db';
import type { Db } from '@/db/client';
import { cronRuns, projects } from '@/db/schema';
import * as repo from '@/db/repo';
import type { Deps } from '@/jobs/deps';
import { runReport } from '@/jobs/report';

const DATE = '2026-12-03';
let db: Db;
let dms: { user: string; text: string }[];
let dmFail: boolean;

function deps(): Deps {
  return {
    db,
    now: () => new Date('2026-12-03T10:00:00Z'),
    chat: {
      postToSpace: async () => {},
      postToUserDm: async (user, text) => {
        if (dmFail) throw new Error('dm down');
        dms.push({ user, text });
      },
    },
    backlog: () => ({
      listIssues: async () => [],
      listStatuses: async () => [],
      getProject: async () => ({ id: 0, name: '' }),
      listProjectUsers: async () => [],
    }),
  };
}

beforeAll(() => {
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
  process.env.PM_EMAIL = 'pm@example.com';
  process.env.APP_URL = 'https://app.test';
});
beforeEach(async () => {
  db = await createTestDb();
  dms = [];
  dmFail = false;
  await repo.updateSettings(db, {
    backlogSpaceUrl: 'https://x.backlog.com',
    backlogApiKey: 'k',
    pmChatUserId: 'users/999',
  });
  await db.insert(projects).values({
    backlogProjectKey: 'A', backlogProjectId: 100, name: 'Alpha', chatSpaceName: 'spaces/A',
    statusMap: { '1': 'open' },
  });
});

describe('runReport', () => {
  it('sends once, second run skipped, report saved', async () => {
    expect(await runReport(deps(), DATE, async () => '- rủi ro')).toBe('sent');
    expect(await runReport(deps(), DATE, async () => null)).toBe('skipped');
    expect(dms).toHaveLength(1);
    expect(dms[0].user).toBe('users/999');
    expect(dms[0].text).toContain('- rủi ro');
    const rep = await repo.getReport(db, DATE);
    expect(rep?.digestText).toBe(dms[0].text);
    expect(rep?.data.projects).toHaveLength(1);
  });

  it('DM failure -> failed, report still saved, run marked failed', async () => {
    dmFail = true;
    expect(await runReport(deps(), DATE, async () => null)).toBe('failed');
    expect(await repo.getReport(db, DATE)).not.toBeNull();
    const runs = await db.select().from(cronRuns);
    expect(runs[0].status).toBe('failed');
    expect(runs[0].error).toBe('dm down');
  });

  it('missing api key -> project error, digest still sent', async () => {
    await repo.updateSettings(db, { backlogApiKey: '' });
    expect(await runReport(deps(), DATE, async () => null)).toBe('sent');
    expect(dms[0].text).toContain('❗ *Alpha*: lỗi — Chưa cấu hình Backlog API key');
  });

  it('no PM chat user id -> report saved, run failed with clear message, no DM', async () => {
    await repo.updateSettings(db, { pmChatUserId: null });
    expect(await runReport(deps(), DATE, async () => null)).toBe('failed');
    expect(dms).toHaveLength(0);
    expect(await repo.getReport(db, DATE)).not.toBeNull();
    const runs = await db.select().from(cronRuns);
    expect(runs[0].status).toBe('failed');
    expect(runs[0].error).toBe('Chưa cấu hình PM chat user id — không gửi được báo cáo qua Google Chat');
  });

  it('empty PM chat user id is treated as missing', async () => {
    await repo.updateSettings(db, { pmChatUserId: '  ' });
    expect(await runReport(deps(), DATE, async () => null)).toBe('failed');
    expect(dms).toHaveLength(0);
  });

  it('includes failed morning run of a project in digest', async () => {
    await repo.claimRun(db, 'A', 'morning', DATE, new Date('2026-12-03T02:00:00Z'));
    await repo.finishRun(db, 'A', 'morning', DATE, false, 'chat down');
    expect(await runReport(deps(), DATE, async () => null)).toBe('sent');
    expect(dms[0].text).toContain('❗ *Alpha*: nhắc sáng lỗi — chat down');
    const rep = await repo.getReport(db, DATE);
    expect(rep?.data.projects[0].morningError).toBe('chat down');
  });

  it('successful morning run adds no failure line', async () => {
    await repo.claimRun(db, 'A', 'morning', DATE, new Date('2026-12-03T02:00:00Z'));
    await repo.finishRun(db, 'A', 'morning', DATE, true);
    await runReport(deps(), DATE, async () => null);
    expect(dms[0].text).not.toContain('nhắc sáng lỗi');
  });
});
