import { describe, it, expect } from 'vitest';
import { defaultStatusMap, statusIdsIn } from '@/domain/status';

describe('defaultStatusMap', () => {
  it('maps Backlog status names to open / done / closed, unknown names to open', () => {
    const map = defaultStatusMap([
      { id: 1, name: 'Open' },
      { id: 2, name: 'In Progress' },
      { id: 3, name: 'Resolved' },
      { id: 4, name: 'Closed' },
      { id: 9, name: 'Chờ review' },
    ]);
    expect(map).toEqual({ 1: 'open', 2: 'open', 3: 'done', 4: 'closed', 9: 'open' });
  });

  it('keys the map by String(id)', () => {
    const map = defaultStatusMap([{ id: 7, name: 'Closed' }]);
    expect(Object.keys(map)).toEqual(['7']);
    expect(map['7']).toBe('closed');
  });
});

describe('statusIdsIn', () => {
  it('returns numeric ids of statuses in the given group', () => {
    const map = { '1': 'open', '2': 'open', '3': 'done', '4': 'closed' } as const;
    expect(statusIdsIn({ ...map }, 'open')).toEqual([1, 2]);
    expect(statusIdsIn({ ...map }, 'done')).toEqual([3]);
    expect(statusIdsIn({ ...map }, 'closed')).toEqual([4]);
  });

  it('returns an empty array when no status is in the group', () => {
    expect(statusIdsIn({ '1': 'open' }, 'closed')).toEqual([]);
  });
});
