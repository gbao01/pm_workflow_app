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

export const MAX_LINES_PER_GROUP = 5;
export const MAX_MESSAGE_CHARS = 4000;
const FOOTER = 'Cập nhật tiến độ trên Backlog giúp mình nhé.';

export interface MorningMessageInput {
  projectName: string;
  today: string;
  lines: ReminderLine[];
  members: Map<number, Member>;
}

/**
 * Builds the morning message with caps (5 lines per assignee group, 4000 chars overall)
 * and returns which reminder lines actually appear in it.
 */
export function composeMorningMessage(
  input: MorningMessageInput,
): { text: string; shown: ReminderLine[] } | null {
  const { projectName, today, lines, members } = input;
  if (lines.length === 0) return null;

  interface Group { sortKey: string; title: string; unassigned: boolean; lines: ReminderLine[] }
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
    g.lines.push(l);
    groups.set(key, g);
  }

  const ordered = [...groups.values()].sort(
    (a, b) => Number(a.unassigned) - Number(b.unassigned) || a.sortKey.localeCompare(b.sortKey, 'vi'),
  );

  const [, mm, dd] = today.split('-');
  const header = [`📋 *Việc hôm nay — ${projectName}* (${dd}/${mm})`, ''];
  const blocks = ordered.map((g) => {
    const shown = g.lines.slice(0, MAX_LINES_PER_GROUP);
    const hidden = g.lines.length - shown.length;
    const out = [g.title, ...shown.map(formatLine)];
    if (hidden > 0) out.push(`• …và ${hidden} việc khác`);
    out.push('');
    return { out, shown, total: g.lines.length };
  });

  const render = (body: string[], tail: string[]) => [...header, ...body, ...tail, FOOTER].join('\n');
  const body: string[] = [];
  const shown: ReminderLine[] = [];
  let i = 0;
  for (; i < blocks.length; i++) {
    const rest = blocks.slice(i + 1).reduce((s, b) => s + b.total, 0);
    const tail = rest > 0 ? [`…và ${rest} việc khác (xem trên Backlog)`, ''] : [];
    const candidate = [...body, ...blocks[i].out];
    // Always keep the first group; afterwards only whole groups that fit.
    if (i > 0 && render(candidate, tail).length > MAX_MESSAGE_CHARS) break;
    body.push(...blocks[i].out);
    shown.push(...blocks[i].shown);
  }
  const dropped = blocks.slice(i).reduce((s, b) => s + b.total, 0);
  const tail = dropped > 0 ? [`…và ${dropped} việc khác (xem trên Backlog)`, ''] : [];
  return { text: render(body, tail), shown };
}

export function buildMorningMessage(input: MorningMessageInput): string | null {
  return composeMorningMessage(input)?.text ?? null;
}
