import { describe, it, expect } from 'vitest';
import { buildMorningMessage, composeMorningMessage } from '@/domain/morning-message';
import type { ClassifiedIssue } from '@/domain/classify';
import type { Member } from '@/db/schema';

function ci(key: string, summary: string, assigneeId: number | null, assigneeName: string | null, kind: 'dueToday' | 'overdue', daysLate = 0): ClassifiedIssue {
  return {
    issue: { id: 1, issueKey: key, summary, dueDate: '2026-12-03', statusId: 1, statusName: 'Open', assigneeId, assigneeName, updated: '', milestones: [] },
    kind,
    daysLate,
  };
}
const mem = (backlogUserId: number, displayName: string, chatUserId: string | null): Member =>
  ({ id: backlogUserId, backlogUserId, displayName, chatUserId, active: true }) as Member;

describe('buildMorningMessage', () => {
  it('returns null for empty lines', () => {
    expect(buildMorningMessage({ projectName: 'P', today: '2026-12-03', lines: [], members: new Map() })).toBeNull();
  });

  it('builds groups, ordering, suffixes and Chưa giao last', () => {
    const members = new Map<number, Member>([
      [1, mem(1, 'Bình', 'users/111')],
      [2, mem(2, 'An', null)],
    ]);
    const out = buildMorningMessage({
      projectName: 'Dự án X',
      today: '2026-12-03',
      members,
      lines: [
        { item: ci('X-9', 'Không ai nhận', null, null, 'overdue', 1), attempt: 1 },
        { item: ci('X-1', 'Việc của Bình', 1, 'Binh Nguyen', 'dueToday'), attempt: 1 },
        { item: ci('X-2', 'Việc trễ của An', 2, 'An Tran', 'overdue', 3), attempt: 2 },
        { item: ci('X-3', 'a'.repeat(81), 2, 'An Tran', 'overdue', 1), attempt: 1 },
        { item: ci('X-4', 'b'.repeat(80), 1, 'Binh Nguyen', 'dueToday'), attempt: 1 },
      ],
    });
    expect(out).toBe(
      [
        '📋 *Việc hôm nay — Dự án X* (03/12)',
        '',
        'An',
        '• X-2 Việc trễ của An — ⚠️ trễ 3 ngày (nhắc lần 2)',
        '• X-3 ' + 'a'.repeat(80) + '… — ⚠️ trễ 1 ngày',
        '',
        '<users/111>',
        '• X-1 Việc của Bình — hạn hôm nay',
        '• X-4 ' + 'b'.repeat(80) + ' — hạn hôm nay',
        '',
        'Chưa giao',
        '• X-9 Không ai nhận — ⚠️ trễ 1 ngày',
        '',
        'Cập nhật tiến độ trên Backlog giúp mình nhé.',
      ].join('\n'),
    );
  });

  it('falls back to assigneeName when member unknown', () => {
    const out = buildMorningMessage({
      projectName: 'P', today: '2026-01-05', members: new Map(),
      lines: [{ item: ci('X-1', 's', 7, 'Lan', 'dueToday'), attempt: 1 }],
    });
    expect(out).toBe('📋 *Việc hôm nay — P* (05/01)\n\nLan\n• X-1 s — hạn hôm nay\n\nCập nhật tiến độ trên Backlog giúp mình nhé.');
  });
});

describe('composeMorningMessage caps', () => {
  const FOOT = 'Cập nhật tiến độ trên Backlog giúp mình nhé.';
  it('caps each assignee group at 5 lines and reports shown lines', () => {
    const lines = Array.from({ length: 8 }, (_, i) => ({
      item: ci(`X-${i + 1}`, `Việc ${i + 1}`, 7, 'Lan', 'dueToday'),
      attempt: 1,
    }));
    const out = composeMorningMessage({ projectName: 'P', today: '2026-12-03', members: new Map(), lines });
    expect(out?.text).toBe(
      [
        '📋 *Việc hôm nay — P* (03/12)',
        '',
        'Lan',
        '• X-1 Việc 1 — hạn hôm nay',
        '• X-2 Việc 2 — hạn hôm nay',
        '• X-3 Việc 3 — hạn hôm nay',
        '• X-4 Việc 4 — hạn hôm nay',
        '• X-5 Việc 5 — hạn hôm nay',
        '• …và 3 việc khác',
        '',
        FOOT,
      ].join('\n'),
    );
    expect(out?.shown.map((l) => l.item.issue.issueKey)).toEqual(['X-1', 'X-2', 'X-3', 'X-4', 'X-5']);
  });

  it('keeps whole groups under 4000 chars and summarizes the rest', () => {
    // 60 assignees x 2 lines of ~100 chars -> far over 4000 chars.
    const lines = [];
    for (let a = 1; a <= 60; a++) {
      for (let j = 1; j <= 2; j++) {
        lines.push({
          item: ci(`X-${a}-${j}`, 's'.repeat(80), a, `Người ${String(a).padStart(2, '0')}`, 'dueToday'),
          attempt: 1,
        });
      }
    }
    const out = composeMorningMessage({ projectName: 'P', today: '2026-12-03', members: new Map(), lines });
    expect(out).not.toBeNull();
    const text = out!.text;
    expect(text.length).toBeLessThanOrEqual(4000);
    const shownGroups = out!.shown.length / 2;
    expect(Number.isInteger(shownGroups)).toBe(true);
    expect(shownGroups).toBeGreaterThan(0);
    const hidden = 120 - out!.shown.length;
    expect(text.endsWith(`…và ${hidden} việc khác (xem trên Backlog)\n\n${FOOT}`)).toBe(true);
    // Every shown line is in the text, no hidden one is.
    for (const l of out!.shown) expect(text).toContain(`• ${l.item.issue.issueKey} `);
    const shownKeys = new Set(out!.shown.map((l) => l.item.issue.issueKey));
    for (const l of lines) if (!shownKeys.has(l.item.issue.issueKey)) expect(text).not.toContain(`• ${l.item.issue.issueKey} `);
  });

  it('buildMorningMessage returns the composed text', () => {
    const args = {
      projectName: 'P', today: '2026-12-03', members: new Map<number, Member>(),
      lines: [{ item: ci('X-1', 's', 7, 'Lan', 'dueToday'), attempt: 1 }],
    };
    expect(buildMorningMessage(args)).toBe(composeMorningMessage(args)?.text);
  });
});
