import { describe, it, expect } from 'vitest';
import { ictDate, resolveSlot, isWorkingDay, daysBetween } from '@/lib/time';

describe('time utils', () => {
  it('ictDate', () => {
    expect(ictDate(new Date('2026-12-03T17:30:00Z'))).toBe('2026-12-04');
  });
  it('resolveSlot', () => {
    expect(resolveSlot(new Date('2026-12-03T02:00:00Z'))).toBe('morning');
    expect(resolveSlot(new Date('2026-12-03T10:05:00Z'))).toBe('report');
    expect(resolveSlot(new Date('2026-12-03T06:00:00Z'))).toBeNull();
  });
  it('isWorkingDay', () => {
    const cfg = { workingDays: [1, 2, 3, 4, 5], holidays: ['2026-12-31'] };
    expect(isWorkingDay('2026-12-05', cfg)).toBe(false);
    expect(isWorkingDay('2026-12-31', cfg)).toBe(false);
    expect(isWorkingDay('2026-12-03', cfg)).toBe(true);
  });
  it('daysBetween', () => {
    expect(daysBetween('2026-12-01', '2026-12-03')).toBe(2);
  });
});
