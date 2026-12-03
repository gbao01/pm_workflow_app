import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { createTestDb } from '../helpers/db';
import type { Db } from '@/db/client';
import { projects, members } from '@/db/schema';
import * as repo from '@/db/repo';

let db: Db;
beforeAll(() => {
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
});
beforeEach(async () => {
  db = await createTestDb();
});

describe('claimRun / finishRun', () => {
  const t0 = new Date('2026-12-03T01:00:00Z');
  it('first claim true; second while running false', async () => {
    expect(await repo.claimRun(db, 'daily', 'am', '2026-12-03', t0)).toBe(true);
    expect(await repo.claimRun(db, 'daily', 'am', '2026-12-03', t0)).toBe(false);
  });
  it('concurrent claims: exactly one wins', async () => {
    const results = await Promise.all([
      repo.claimRun(db, 'daily', 'am', '2026-12-03', t0),
      repo.claimRun(db, 'daily', 'am', '2026-12-03', t0),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });
  it('false after success', async () => {
    await repo.claimRun(db, 'daily', 'am', '2026-12-03', t0);
    await repo.finishRun(db, 'daily', 'am', '2026-12-03', true);
    expect(await repo.claimRun(db, 'daily', 'am', '2026-12-03')).toBe(false);
  });
  it('true again after failure', async () => {
    await repo.claimRun(db, 'daily', 'am', '2026-12-03', t0);
    await repo.finishRun(db, 'daily', 'am', '2026-12-03', false, 'x');
    expect(await repo.claimRun(db, 'daily', 'am', '2026-12-03')).toBe(true);
  });
  it('reclaims stale running (11 min), blocks at 9 min', async () => {
    await repo.claimRun(db, 'daily', 'am', '2026-12-03', t0);
    expect(await repo.claimRun(db, 'daily', 'am', '2026-12-03', new Date(t0.getTime() + 9 * 60_000))).toBe(false);
    expect(await repo.claimRun(db, 'daily', 'am', '2026-12-03', new Date(t0.getTime() + 11 * 60_000))).toBe(true);
  });
  it('different slots are independent', async () => {
    await repo.claimRun(db, 'daily', 'am', '2026-12-03', t0);
    expect(await repo.claimRun(db, 'daily', 'pm', '2026-12-03', t0)).toBe(true);
  });
});

describe('settings', () => {
  it('creates default row and updates; api key is encrypted at rest', async () => {
    const s = await repo.getSettings(db);
    expect(s.id).toBe(1);
    expect(s.workingDays).toEqual([1, 2, 3, 4, 5]);
    expect(s.holidays).toEqual([]);
    expect(await repo.getBacklogApiKey(db)).toBeNull();
    await repo.updateSettings(db, { backlogSpaceUrl: 'https://x.backlog.com', backlogApiKey: 'secret' });
    const s2 = await repo.getSettings(db);
    expect(s2.backlogSpaceUrl).toBe('https://x.backlog.com');
    expect(s2.backlogApiKeyEnc).not.toContain('secret');
    expect(await repo.getBacklogApiKey(db)).toBe('secret');
  });
});

describe('projects/members/reminders/reports', () => {
  it('lists enabled projects and members map', async () => {
    await db.insert(projects).values([
      { backlogProjectKey: 'A', backlogProjectId: 1, name: 'A', chatSpaceName: 'spaces/A', statusMap: {} },
      { backlogProjectKey: 'B', backlogProjectId: 2, name: 'B', chatSpaceName: 'spaces/B', enabled: false, statusMap: {} },
    ]);
    await db.insert(members).values({ backlogUserId: 7, displayName: 'An' });
    expect((await repo.listEnabledProjects(db)).map((p) => p.backlogProjectKey)).toEqual(['A']);
    expect((await repo.listMembers(db)).get(7)?.displayName).toBe('An');
  });
  it('reminders: last, on date', async () => {
    const [p] = await db
      .insert(projects)
      .values({ backlogProjectKey: 'A', backlogProjectId: 1, name: 'A', chatSpaceName: 'spaces/A', statusMap: {} })
      .returning();
    expect(await repo.lastReminder(db, p.id, 'A-1')).toBeNull();
    await repo.insertReminders(db, [
      { projectId: p.id, issueKey: 'A-1', date: '2026-12-02', attempt: 1, sentAt: new Date('2026-12-02T02:00:00Z'), assigneeId: 7 },
      { projectId: p.id, issueKey: 'A-1', date: '2026-12-03', attempt: 2, sentAt: new Date('2026-12-03T02:00:00Z'), assigneeId: null },
    ]);
    const last = await repo.lastReminder(db, p.id, 'A-1');
    expect(last?.attempt).toBe(2);
    expect(last?.sentAt).toEqual(new Date('2026-12-03T02:00:00Z'));
    expect(await repo.remindersOn(db, p.id, '2026-12-02')).toHaveLength(1);
  });
  it('reports save/get/list; save overwrites', async () => {
    await repo.saveReport(db, '2026-12-02', 'd1', { date: 'x', projects: [], aiSummary: 'a1' });
    await repo.saveReport(db, '2026-12-03', 'd2', { date: 'x', projects: [], aiSummary: 'a2' });
    await repo.saveReport(db, '2026-12-03', 'd3', { date: 'x', projects: [], aiSummary: 'a3' });
    expect((await repo.getReport(db, '2026-12-03'))?.digestText).toBe('d3');
    expect(await repo.getReport(db, '1999-01-01')).toBeNull();
    expect(await repo.listReportDates(db)).toEqual(['2026-12-03', '2026-12-02']);
  });
});

describe('listRecentRuns / listRunsOn', () => {
  const t = (s: string) => new Date(s);
  it('returns runs of the last N days, date desc then updatedAt desc', async () => {
    await repo.claimRun(db, 'A', 'morning', '2026-11-20', t('2026-11-20T02:00:00Z'));
    await repo.claimRun(db, 'A', 'morning', '2026-12-02', t('2026-12-02T02:00:00Z'));
    await repo.claimRun(db, 'A', 'morning', '2026-12-03', t('2026-12-03T02:00:00Z'));
    await repo.claimRun(db, 'digest', 'report', '2026-12-03', t('2026-12-03T10:00:00Z'));
    const rows = await repo.listRecentRuns(db, 7, '2026-12-03');
    expect(rows.map((r) => [r.date, r.scope, r.slot, r.status, r.error])).toEqual([
      ['2026-12-03', 'digest', 'report', 'running', null],
      ['2026-12-03', 'A', 'morning', 'running', null],
      ['2026-12-02', 'A', 'morning', 'running', null],
    ]);
  });
  it('listRunsOn filters by date and slot', async () => {
    await repo.claimRun(db, 'A', 'morning', '2026-12-03', t('2026-12-03T02:00:00Z'));
    await repo.claimRun(db, 'digest', 'report', '2026-12-03', t('2026-12-03T10:00:00Z'));
    await repo.claimRun(db, 'B', 'morning', '2026-12-02', t('2026-12-02T02:00:00Z'));
    const rows = await repo.listRunsOn(db, '2026-12-03', 'morning');
    expect(rows.map((r) => r.scope)).toEqual(['A']);
  });
});
