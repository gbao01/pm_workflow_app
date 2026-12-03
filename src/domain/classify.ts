import type { BacklogIssue } from '@/backlog/types';
import { daysBetween } from '@/lib/time';

export interface ClassifiedIssue {
  issue: BacklogIssue;
  kind: 'dueToday' | 'overdue';
  daysLate: number;
}

/**
 * Classify issues (already filtered to the open group) that are due today or overdue.
 * Issues due after `today` or without a due date are dropped.
 * Order: overdue by daysLate descending, then dueToday; ties broken by issueKey ascending.
 */
export function classifyOpenIssues(issues: BacklogIssue[], today: string): ClassifiedIssue[] {
  const out: ClassifiedIssue[] = [];
  for (const issue of issues) {
    if (issue.dueDate === null) continue;
    const diff = daysBetween(issue.dueDate, today);
    if (diff > 0) out.push({ issue, kind: 'overdue', daysLate: diff });
    else if (diff === 0) out.push({ issue, kind: 'dueToday', daysLate: 0 });
  }
  const rank = (c: ClassifiedIssue) => (c.kind === 'overdue' ? 0 : 1);
  return out.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      b.daysLate - a.daysLate ||
      (a.issue.issueKey < b.issue.issueKey ? -1 : a.issue.issueKey > b.issue.issueKey ? 1 : 0),
  );
}

/**
 * Attempt number for the next reminder.
 * Starts at 1; continues counting unless the issue was updated after the last reminder was sent,
 * in which case the count restarts at 1.
 */
export function nextAttempt(
  prev: { attempt: number; sentAt: Date } | null,
  issueUpdated: Date,
): number {
  if (prev === null) return 1;
  if (issueUpdated.getTime() > prev.sentAt.getTime()) return 1;
  return prev.attempt + 1;
}
