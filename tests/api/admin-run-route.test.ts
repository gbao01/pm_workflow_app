import { beforeEach, describe, expect, it, vi } from 'vitest';

const afterCbs: (() => unknown)[] = [];
vi.mock('next/server', async () => {
  const actual = await vi.importActual<typeof import('next/server')>('next/server');
  return { ...actual, after: (cb: () => unknown) => void afterCbs.push(cb) };
});
vi.mock('@/jobs/tick', () => ({ handleTick: vi.fn(async () => ({})) }));
vi.mock('@/jobs/make-deps', () => ({ makeDeps: vi.fn(() => ({})) }));
const authMock = vi.fn();
vi.mock('@/auth', () => ({ auth: () => authMock() }));

import { handleTick } from '@/jobs/tick';
import { POST } from '@/app/api/admin/run/route';

const req = (body: unknown) =>
  new Request('http://x/api/admin/run', { method: 'POST', body: JSON.stringify(body) });

beforeEach(() => {
  process.env.PM_EMAIL = 'pm@acme.com';
  afterCbs.length = 0;
  vi.clearAllMocks();
});

describe('POST /api/admin/run', () => {
  it('401 without session', async () => {
    authMock.mockResolvedValue(null);
    expect((await POST(req({ slot: 'morning' }))).status).toBe(401);
    expect(afterCbs).toHaveLength(0);
  });
  it('401 for other email', async () => {
    authMock.mockResolvedValue({ user: { email: 'x@y.com' } });
    expect((await POST(req({ slot: 'morning' }))).status).toBe(401);
  });
  it('400 on bad slot', async () => {
    authMock.mockResolvedValue({ user: { email: 'pm@acme.com' } });
    expect((await POST(req({ slot: 'nope' }))).status).toBe(400);
    expect(afterCbs).toHaveLength(0);
  });
  it('202 and runs handleTick with slot', async () => {
    authMock.mockResolvedValue({ user: { email: 'pm@acme.com' } });
    const res = await POST(req({ slot: 'report' }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ accepted: true });
    await afterCbs[0]();
    expect(handleTick).toHaveBeenCalledWith({}, { slot: 'report' });
  });
  it('logs the run result', async () => {
    authMock.mockResolvedValue({ user: { email: 'pm@acme.com' } });
    vi.mocked(handleTick).mockResolvedValueOnce({ slot: 'report', date: '2026-12-03', result: 'sent' });
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    await POST(req({ slot: 'report' }));
    await afterCbs[0]();
    expect(spy).toHaveBeenCalledWith('[tick]', JSON.stringify({ slot: 'report', date: '2026-12-03', result: 'sent' }));
  });
});
