import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { createTestDb } from '../helpers/db';
import type { Db } from '@/db/client';
import { members, projectMembers, projects } from '@/db/schema';
import * as repo from '@/db/repo';
import {
  addProjectCore,
  saveBacklogConfigCore,
  syncMembersCore,
  updateMemberCore,
  updateProjectCore,
  updateScheduleCore,
} from '@/app/(pm)/settings/core';

let db: Db;
let calls: string[];
let fail: Error | null;
const backlog = (apiKey: string, baseUrl: string) => ({
  getProject: async (key: string) => {
    calls.push(`getProject:${key}:${apiKey}:${baseUrl}`);
    if (fail) throw fail;
    return { id: 99, name: 'Dự án ' + key };
  },
  listStatuses: async () => {
    calls.push('listStatuses');
    return [
      { id: 1, name: 'Open' },
      { id: 3, name: 'Resolved' },
      { id: 4, name: 'Closed' },
    ];
  },
  listProjectUsers: async () => {
    calls.push('listProjectUsers');
    return [
      { id: 7, name: 'An', mailAddress: null },
      { id: 8, name: 'Bình', mailAddress: null },
    ];
  },
  listIssues: async () => [],
});

beforeAll(() => {
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
});
beforeEach(async () => {
  db = await createTestDb();
  calls = [];
  fail = null;
  await repo.updateSettings(db, { backlogSpaceUrl: 'https://a.backlog.com', backlogApiKey: 'k1' });
});

describe('addProjectCore', () => {
  it('rejects invalid chatSpaceName without touching DB or Backlog', async () => {
    await expect(addProjectCore(db, backlog, { backlogProjectKey: 'ABC', chatSpaceName: 'abc' })).rejects.toThrow(
      /space/i,
    );
    expect(calls).toEqual([]);
    expect(await db.select().from(projects)).toHaveLength(0);
  });
  it('adds project with default status map', async () => {
    await addProjectCore(db, backlog, { backlogProjectKey: 'ABC', chatSpaceName: 'spaces/AAA-1' });
    const [p] = await db.select().from(projects);
    expect(p).toMatchObject({ backlogProjectKey: 'ABC', backlogProjectId: 99, name: 'Dự án ABC' });
    expect(p.statusMap).toEqual({ '1': 'open', '3': 'done', '4': 'closed' });
  });
});

describe('updateProjectCore', () => {
  it('validates chatSpaceName and updates fields', async () => {
    await addProjectCore(db, backlog, { backlogProjectKey: 'ABC', chatSpaceName: 'spaces/AAA' });
    const [p] = await db.select().from(projects);
    await expect(updateProjectCore(db, p.id, { chatSpaceName: 'x' })).rejects.toThrow();
    await updateProjectCore(db, p.id, { enabled: false, statusMap: { '1': 'done' } });
    const [q] = await db.select().from(projects);
    expect(q.enabled).toBe(false);
    expect(q.statusMap).toEqual({ '1': 'done' });
  });
  it('rejects invalid statusMap group', async () => {
    await expect(updateProjectCore(db, 1, { statusMap: { '1': 'zzz' as never } })).rejects.toThrow();
  });
});

describe('syncMembersCore', () => {
  it('is idempotent and keeps chatUserId', async () => {
    await addProjectCore(db, backlog, { backlogProjectKey: 'ABC', chatSpaceName: 'spaces/AAA' });
    const [p] = await db.select().from(projects);
    await syncMembersCore(db, backlog, p.id);
    const [an] = (await db.select().from(members)).filter((m) => m.backlogUserId === 7);
    await updateMemberCore(db, an.id, { chatUserId: 'users/123', role: 'lead' });
    await syncMembersCore(db, backlog, p.id);
    expect(await db.select().from(members)).toHaveLength(2);
    expect(await db.select().from(projectMembers)).toHaveLength(2);
    const [an2] = (await db.select().from(members)).filter((m) => m.backlogUserId === 7);
    expect(an2.chatUserId).toBe('users/123');
    const list = await repo.listProjectMembers(db, p.id);
    expect(list.find((m) => m.backlogUserId === 7)?.role).toBe('lead');
  });
});

describe('updateMemberCore', () => {
  it('validates chatUserId, empty -> null', async () => {
    const m = await repo.upsertMember(db, { backlogUserId: 1, displayName: 'X' });
    await expect(updateMemberCore(db, m.id, { chatUserId: 'abc' })).rejects.toThrow();
    await updateMemberCore(db, m.id, { chatUserId: '' });
    expect((await db.select().from(members))[0].chatUserId).toBeNull();
  });
});

describe('saveBacklogConfigCore', () => {
  it('keeps old key when apiKey empty', async () => {
    const r = await saveBacklogConfigCore(db, backlog, { spaceUrl: 'https://b.backlog.com', apiKey: '' });
    expect(r).toEqual({ ok: true, message: 'Đã lưu' });
    expect(await repo.getBacklogApiKey(db)).toBe('k1');
    expect((await repo.getSettings(db)).backlogSpaceUrl).toBe('https://b.backlog.com');
  });
  it('rejects malformed or non-http URLs', async () => {
    for (const spaceUrl of ['https://[bad', 'ftp://a.com', 'abc']) {
      await expect(saveBacklogConfigCore(db, backlog, { spaceUrl, apiKey: 'zzz' })).rejects.toThrow(/URL Backlog/);
    }
    expect(await repo.getBacklogApiKey(db)).toBe('k1');
  });
  it('replaces key when given', async () => {
    await saveBacklogConfigCore(db, backlog, { spaceUrl: 'https://b.backlog.com', apiKey: 'k2' });
    expect(await repo.getBacklogApiKey(db)).toBe('k2');
  });
  it('reports backlog failure after saving', async () => {
    await addProjectCore(db, backlog, { backlogProjectKey: 'ABC', chatSpaceName: 'spaces/AAA' });
    fail = new Error('boom');
    const r = await saveBacklogConfigCore(db, backlog, { spaceUrl: 'https://b.backlog.com', apiKey: 'k3' });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('Đã lưu nhưng không kết nối được Backlog: boom');
    expect(await repo.getBacklogApiKey(db)).toBe('k3');
  });
});

describe('updateScheduleCore', () => {
  it('saves valid schedule', async () => {
    await updateScheduleCore(db, { workingDays: [1, 2, 3], holidays: ['2026-12-25'], pmChatUserId: 'users/55' });
    const s = await repo.getSettings(db);
    expect(s).toMatchObject({ workingDays: [1, 2, 3], holidays: ['2026-12-25'], pmChatUserId: 'users/55' });
    await updateScheduleCore(db, { workingDays: [1], holidays: [], pmChatUserId: '' });
    expect((await repo.getSettings(db)).pmChatUserId).toBeNull();
  });
  it('rejects bad input', async () => {
    await expect(updateScheduleCore(db, { workingDays: [0], holidays: [] })).rejects.toThrow();
    await expect(updateScheduleCore(db, { workingDays: [8], holidays: [] })).rejects.toThrow();
    await expect(updateScheduleCore(db, { workingDays: [1], holidays: ['25/12/2026'] })).rejects.toThrow();
    await expect(updateScheduleCore(db, { workingDays: [1], holidays: [], pmChatUserId: 'u1' })).rejects.toThrow();
  });
});
