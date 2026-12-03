import { describe, it, expect } from 'vitest';
import { buildMorningMessage } from '@/domain/morning-message';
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
