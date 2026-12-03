import { beforeEach, describe, expect, it, vi } from 'vitest';

const afterCbs: (() => unknown)[] = [];
vi.mock('next/server', async () => {
  const actual = await vi.importActual<typeof import('next/server')>('next/server');
  return { ...actual, after: (cb: () => unknown) => void afterCbs.push(cb) };
});
vi.mock('@/jobs/tick', () => ({ handleTick: vi.fn(async () => ({})) }));
vi.mock('@/jobs/make-deps', () => ({ makeDeps: vi.fn(() => ({})) }));

import { handleTick } from '@/jobs/tick';
import { POST } from '@/app/api/cron/tick/route';

function req(auth?: string) {
  return new Request('http://x/api/cron/tick', {
    method: 'POST',
    headers: auth ? { authorization: auth } : {},
  });
}

beforeEach(() => {
  process.env.CRON_SECRET = 'sekret';
  afterCbs.length = 0;
  vi.clearAllMocks();
});

describe('POST /api/cron/tick', () => {
  it('401 without bearer', async () => {
    expect((await POST(req())).status).toBe(401);
    expect(afterCbs).toHaveLength(0);
  });
  it('401 with wrong bearer (incl. length mismatch)', async () => {
    expect((await POST(req('Bearer nope'))).status).toBe(401);
    expect((await POST(req('Bearer sekreT'))).status).toBe(401);
  });
  it('202 and schedules tick with right bearer', async () => {
    const res = await POST(req('Bearer sekret'));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ accepted: true });
    await afterCbs[0]();
    expect(handleTick).toHaveBeenCalledTimes(1);
  });
  it('after callback never throws', async () => {
    vi.mocked(handleTick).mockRejectedValueOnce(new Error('boom'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await POST(req('Bearer sekret'));
    await expect(afterCbs[0]()).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
  });
  it('logs the tick result', async () => {
    vi.mocked(handleTick).mockResolvedValueOnce({ slot: 'morning', date: '2026-12-03', result: [] });
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    await POST(req('Bearer sekret'));
    await afterCbs[0]();
    expect(spy).toHaveBeenCalledWith('[tick]', JSON.stringify({ slot: 'morning', date: '2026-12-03', result: [] }));
  });
  it('500 with clear error when CRON_SECRET is unset', async () => {
    delete process.env.CRON_SECRET;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(req('Bearer sekret'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'CRON_SECRET chưa được cấu hình' });
    expect(spy).toHaveBeenCalled();
    expect(afterCbs).toHaveLength(0);
  });
});
