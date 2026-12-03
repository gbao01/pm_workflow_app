import { describe, it, expect } from 'vitest';
import type { BacklogIssue } from '@/backlog/types';
import { classifyOpenIssues, nextAttempt } from '@/domain/classify';

const TODAY = '2026-12-03';

function issue(key: string, dueDate: string | null, overrides: Partial<BacklogIssue> = {}): BacklogIssue {
  return {
    id: Number(key.replace(/\D/g, '')) || 1,
    issueKey: key,
    summary: `summary ${key}`,
    dueDate,
    statusId: 1,
    statusName: 'Open',
    assigneeId: 10,
    assigneeName: 'Dev',
    updated: '2026-12-01T00:00:00Z',
    milestones: [],
    ...overrides,
  };
}

describe('classifyOpenIssues', () => {
  it('marks due-today issues as dueToday with daysLate 0', () => {
    const [c] = classifyOpenIssues([issue('PM-1', TODAY)], TODAY);
    expect(c.kind).toBe('dueToday');
    expect(c.daysLate).toBe(0);
  });

  it('marks past-due issues as overdue with daysLate = days since due date', () => {
    const [c] = classifyOpenIssues([issue('PM-2', '2026-12-01')], TODAY);
    expect(c.kind).toBe('overdue');
    expect(c.daysLate).toBe(2);
  });

  it('drops future-due and no-due-date issues', () => {
    const result = classifyOpenIssues(
      [issue('PM-3', '2026-12-05'), issue('PM-4', null)],
      TODAY,
    );
    expect(result).toEqual([]);
  });

  it('orders overdue by daysLate descending, then dueToday', () => {
    const result = classifyOpenIssues(
      [
        issue('PM-10', TODAY),
        issue('PM-11', '2026-12-02'),
        issue('PM-12', '2026-11-28'),
        issue('PM-13', '2026-12-01'),
      ],
      TODAY,
    );
    expect(result.map((c) => c.issue.issueKey)).toEqual(['PM-12', 'PM-13', 'PM-11', 'PM-10']);
  });

  it('tie-breaks by issueKey ascending', () => {
    const result = classifyOpenIssues(
      [issue('PM-9', TODAY), issue('PM-2', TODAY), issue('PM-5', TODAY)],
      TODAY,
    );
    expect(result.map((c) => c.issue.issueKey)).toEqual(['PM-2', 'PM-5', 'PM-9']);
  });

  it('does not mutate the input array', () => {
    const input = [issue('PM-2', TODAY), issue('PM-1', '2026-11-30')];
    const before = input.map((i) => i.issueKey);
    classifyOpenIssues(input, TODAY);
    expect(input.map((i) => i.issueKey)).toEqual(before);
  });
});

describe('nextAttempt', () => {
  const T = new Date('2026-12-03T03:00:00Z');

  it('returns 1 when there is no previous reminder', () => {
    expect(nextAttempt(null, new Date('2026-12-01T00:00:00Z'))).toBe(1);
  });

  it('continues the count when the issue has not been updated since the last reminder', () => {
    expect(nextAttempt({ attempt: 2, sentAt: T }, new Date(T.getTime() - 3_600_000))).toBe(3);
  });

  it('restarts at 1 when the issue was updated after the last reminder', () => {
    expect(nextAttempt({ attempt: 2, sentAt: T }, new Date(T.getTime() + 3_600_000))).toBe(1);
  });

  it('treats an update at exactly sentAt as not newer (continues the count)', () => {
    expect(nextAttempt({ attempt: 2, sentAt: T }, new Date(T.getTime()))).toBe(3);
  });
});
