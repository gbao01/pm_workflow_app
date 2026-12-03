import type { ClassifiedIssue } from '@/domain/classify';
import type { Member } from '@/db/schema';

export interface ReminderLine {
  item: ClassifiedIssue;
  attempt: number;
}

const UNASSIGNED = 'Chưa giao';
const MAX_SUMMARY = 80;

function truncate(s: string): string {
  return s.length > MAX_SUMMARY ? s.slice(0, MAX_SUMMARY) + '…' : s;
}

function formatLine({ item, attempt }: ReminderLine): string {
  const { issue, kind, daysLate } = item;
  let tail = kind === 'dueToday' ? 'hạn hôm nay' : `⚠️ trễ ${daysLate} ngày`;
  if (kind === 'overdue' && attempt >= 2) tail += ` (nhắc lần ${attempt})`;
  return `• ${issue.issueKey} ${truncate(issue.summary)} — ${tail}`;
}

export function buildMorningMessage(input: {
  projectName: string;
  today: string;
  lines: ReminderLine[];
  members: Map<number, Member>;
}): string | null {
  const { projectName, today, lines, members } = input;
  if (lines.length === 0) return null;

  interface Group { sortKey: string; title: string; unassigned: boolean; lines: string[] }
  const groups = new Map<string, Group>();
  for (const l of lines) {
    const { assigneeId, assigneeName } = l.item.issue;
    let key: string;
    let g: Group;
    if (assigneeId === null) {
      key = 'none';
      g = groups.get(key) ?? { sortKey: UNASSIGNED, title: UNASSIGNED, unassigned: true, lines: [] };
    } else {
      key = `u${assigneeId}`;
      const m = members.get(assigneeId);
      const name = m?.displayName ?? assigneeName ?? String(assigneeId);
      g = groups.get(key) ?? {
        sortKey: name,
        title: m?.chatUserId ? `<${m.chatUserId}>` : name,
        unassigned: false,
        lines: [],
      };
    }
    g.lines.push(formatLine(l));
    groups.set(key, g);
  }

  const ordered = [...groups.values()].sort(
    (a, b) => Number(a.unassigned) - Number(b.unassigned) || a.sortKey.localeCompare(b.sortKey, 'vi'),
  );

  const [, mm, dd] = today.split('-');
  const out: string[] = [`📋 *Việc hôm nay — ${projectName}* (${dd}/${mm})`, ''];
  for (const g of ordered) out.push(g.title, ...g.lines, '');
  out.push('Cập nhật tiến độ trên Backlog giúp mình nhé.');
  return out.join('\n');
}
