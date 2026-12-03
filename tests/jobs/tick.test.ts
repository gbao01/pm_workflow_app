import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../helpers/db';
import type { Deps } from '@/jobs/deps';

vi.mock('@/jobs/morning', () => ({ runMorning: vi.fn(async () => [{ projectKey: 'A' }]) }));
vi.mock('@/jobs/report', () => ({ runReport: vi.fn(async () => 'sent') }));

import { runMorning } from '@/jobs/morning';
import { runReport } from '@/jobs/report';
import { handleTick } from '@/jobs/tick';

let chatCalls: number;
async function mk(iso: string): Promise<Deps> {
  const db = await createTestDb();
  return {
    db,
    now: () => new Date(iso),
    chat: {
      postToSpace: async () => {
        chatCalls++;
      },
      postToUserDm: async () => {
        chatCalls++;
      },
    },
    backlog: () => {
      throw new Error('unused');
    },
  };
}

beforeEach(() => {
  chatCalls = 0;
  vi.clearAllMocks();
});

describe('handleTick', () => {
  it('skips on Saturday', async () => {
    const r = await handleTick(await mk('2026-12-05T02:00:00Z'));
    expect(r.skippedReason).toBe('non-working-day');
    expect(chatCalls).toBe(0);
    expect(runMorning).not.toHaveBeenCalled();
  });
  it('no-slot at 13:00 ICT', async () => {
    const r = await handleTick(await mk('2026-12-03T06:00:00Z'));
    expect(r.skippedReason).toBe('no-slot');
    expect(r.slot).toBeNull();
  });
  it('runs morning Thursday 9:02 ICT', async () => {
    const d = await mk('2026-12-03T02:02:00Z');
    const r = await handleTick(d);
    expect(runMorning).toHaveBeenCalledWith(d, '2026-12-03');
    expect(r).toMatchObject({ slot: 'morning', date: '2026-12-03', result: [{ projectKey: 'A' }] });
  });
  it('runs report at 17:00 ICT with summarize', async () => {
    const d = await mk('2026-12-03T10:00:00Z');
    const summarize = vi.fn(async () => null);
    const r = await handleTick(d, { summarize });
    expect(runReport).toHaveBeenCalledWith(d, '2026-12-03', summarize);
    expect(r.result).toBe('sent');
  });
  it('manual slot skips time window and working-day check', async () => {
    const d = await mk('2026-12-05T06:00:00Z');
    const r = await handleTick(d, { slot: 'morning' });
    expect(runMorning).toHaveBeenCalledWith(d, '2026-12-05');
    expect(r.skippedReason).toBeUndefined();
  });
});
