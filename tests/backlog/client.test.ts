import { describe, it, expect, vi } from 'vitest';
import { BacklogClient, BacklogError } from '@/backlog/client';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const rawIssue = (i: number, over: Record<string, unknown> = {}) => ({
  id: i,
  issueKey: `P-${i}`,
  summary: `s${i}`,
  dueDate: '2026-12-03T00:00:00Z',
  status: { id: 2, name: 'Đang xử lý' },
  assignee: { id: 7, name: 'An' },
  updated: '2026-12-02T10:00:00Z',
  milestone: [{ id: 1, name: 'M1', releaseDueDate: '2026-12-31T00:00:00Z' }],
  ...over,
});

describe('BacklogClient secret hygiene', () => {
  it('does not leak apiKey when fetch throws', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new TypeError('Failed to parse URL from https://x/api?apiKey=SECRETKEY'));
    const c = new BacklogClient('https://x', 'SECRETKEY', fetchFn as unknown as typeof fetch);
    const err = await c.getProject('P').catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).not.toContain('SECRETKEY');
    expect(err.message).toContain('/api/v2/projects/P');
  });
  it('does not leak apiKey when body is not JSON', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('<html>', { status: 200 }));
    const c = new BacklogClient('https://x', 'SECRETKEY', fetchFn as unknown as typeof fetch);
    const err = await c.getProject('P').catch((e) => e);
    expect(err.message).not.toContain('SECRETKEY');
  });
});

describe('BacklogClient', () => {
  it('listIssues builds query and paginates until a short page', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(json(Array.from({ length: 100 }, (_, i) => rawIssue(i))))
      .mockResolvedValueOnce(json(Array.from({ length: 30 }, (_, i) => rawIssue(100 + i))));
    const c = new BacklogClient('https://acme.backlog.com/', 'KEY', fetchFn as unknown as typeof fetch);
    const issues = await c.listIssues({ projectId: 5, statusIds: [2, 3], updatedSince: '2026-12-01' });
    expect(issues).toHaveLength(130);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const u0 = new URL(fetchFn.mock.calls[0][0]);
    expect(u0.origin + u0.pathname).toBe('https://acme.backlog.com/api/v2/issues');
    expect(u0.searchParams.get('apiKey')).toBe('KEY');
    expect(u0.searchParams.getAll('projectId[]')).toEqual(['5']);
    expect(u0.searchParams.getAll('statusId[]')).toEqual(['2', '3']);
    expect(u0.searchParams.get('count')).toBe('100');
    expect(u0.searchParams.get('offset')).toBe('0');
    expect(u0.searchParams.get('updatedSince')).toBe('2026-12-01');
    expect(new URL(fetchFn.mock.calls[1][0]).searchParams.get('offset')).toBe('100');
  });

  it('normalizes issues', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      json([rawIssue(1), rawIssue(2, { dueDate: null, assignee: null, milestone: [{ id: 3, name: 'M', releaseDueDate: null }] })]),
    );
    const c = new BacklogClient('https://acme.backlog.com', 'KEY', fetchFn as unknown as typeof fetch);
    const [a, b] = await c.listIssues({ projectId: 5 });
    expect(a).toMatchObject({
      issueKey: 'P-1', dueDate: '2026-12-03', statusId: 2, statusName: 'Đang xử lý',
      assigneeId: 7, assigneeName: 'An', updated: '2026-12-02T10:00:00Z',
      milestones: [{ id: 1, name: 'M1', releaseDueDate: '2026-12-31' }],
    });
    expect(b.dueDate).toBeNull();
    expect(b.assigneeId).toBeNull();
    expect(b.assigneeName).toBeNull();
    expect(b.milestones[0].releaseDueDate).toBeNull();
    expect(new URL(fetchFn.mock.calls[0][0]).searchParams.has('statusId[]')).toBe(false);
  });

  it('getProject, listStatuses, listProjectUsers', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(json({ id: 9, name: 'Proj', extra: 1 }))
      .mockResolvedValueOnce(json([{ id: 1, name: 'Mới', color: '#f00' }]))
      .mockResolvedValueOnce(json([{ id: 4, name: 'Bình', mailAddress: 'b@x.com' }, { id: 5, name: 'C' }]));
    const c = new BacklogClient('https://acme.backlog.com', 'KEY', fetchFn as unknown as typeof fetch);
    expect(await c.getProject('PM')).toEqual({ id: 9, name: 'Proj' });
    expect(await c.listStatuses('PM')).toEqual([{ id: 1, name: 'Mới' }]);
    expect(await c.listProjectUsers('PM')).toEqual([
      { id: 4, name: 'Bình', mailAddress: 'b@x.com' },
      { id: 5, name: 'C', mailAddress: null },
    ]);
    expect(new URL(fetchFn.mock.calls[1][0]).pathname).toBe('/api/v2/projects/PM/statuses');
    expect(new URL(fetchFn.mock.calls[2][0]).pathname).toBe('/api/v2/projects/PM/users');
  });

  it('throws BacklogError on 401 without leaking the apiKey', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ errors: [] }, 401));
    const c = new BacklogClient('https://acme.backlog.com', 'SECRETKEY', fetchFn as unknown as typeof fetch);
    const err = await c.getProject('PM').catch((e) => e);
    expect(err).toBeInstanceOf(BacklogError);
    expect(err.status).toBe(401);
    expect(err.message).toContain('401');
    expect(err.message).toContain('/api/v2/projects/PM');
    expect(err.message).not.toContain('SECRETKEY');
  });
});

describe('BacklogClient time budget', () => {
  it('passes an abort signal to fetch', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ id: 1, name: 'P' }));
    const c = new BacklogClient('https://x', 'K', fetchFn as unknown as typeof fetch);
    await c.getProject('P');
    expect(fetchFn.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });
  it('timeout -> Vietnamese error with path only, no apiKey', async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValue(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
    const c = new BacklogClient('https://x', 'SECRETKEY', fetchFn as unknown as typeof fetch);
    const err = await c.getProject('P').catch((e) => e);
    expect(err.message).toBe('Backlog không phản hồi (quá 10 giây) tại /api/v2/projects/P');
  });
  it('listIssues stops after 50 pages and keeps results', async () => {
    const fetchFn = vi
      .fn()
      .mockImplementation(async () => json(Array.from({ length: 100 }, (_, i) => rawIssue(i))));
    const c = new BacklogClient('https://x', 'K', fetchFn as unknown as typeof fetch);
    const issues = await c.listIssues({ projectId: 1 });
    expect(fetchFn).toHaveBeenCalledTimes(50);
    expect(issues).toHaveLength(5000);
  });
});
