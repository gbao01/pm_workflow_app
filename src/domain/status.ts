import type { BacklogStatus } from '@/backlog/types';

export type StatusGroup = 'open' | 'done' | 'closed';
export type StatusMap = Record<string, StatusGroup>;

const OPEN_NAMES = new Set(['Open', 'In Progress']);
const DONE_NAMES = new Set(['Resolved']);
const CLOSED_NAMES = new Set(['Closed']);

/** Default mapping from Backlog status names to groups. Unknown names fall back to 'open'. Keys are String(id). */
export function defaultStatusMap(statuses: BacklogStatus[]): StatusMap {
  const map: StatusMap = {};
  for (const s of statuses) {
    let group: StatusGroup = 'open';
    if (DONE_NAMES.has(s.name)) group = 'done';
    else if (CLOSED_NAMES.has(s.name)) group = 'closed';
    else if (OPEN_NAMES.has(s.name)) group = 'open';
    map[String(s.id)] = group;
  }
  return map;
}

/** Numeric status ids that belong to the given group. */
export function statusIdsIn(map: StatusMap, group: StatusGroup): number[] {
  return Object.entries(map)
    .filter(([, g]) => g === group)
    .map(([id]) => Number(id));
}
