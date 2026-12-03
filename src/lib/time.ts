export type Slot = 'morning' | 'report';

const TZ = 'Asia/Ho_Chi_Minh';

const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

function ictParts(now: Date) {
  const p: Record<string, string> = {};
  for (const part of partsFmt.formatToParts(now)) p[part.type] = part.value;
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** Date (YYYY-MM-DD) in ICT (Asia/Ho_Chi_Minh). */
export function ictDate(now: Date): string {
  return ictParts(now).date;
}

/** Hour in [8,11) ICT -> morning; [16,19) -> report; otherwise null. */
export function resolveSlot(now: Date): Slot | null {
  const { hour } = ictParts(now);
  if (hour >= 8 && hour < 11) return 'morning';
  if (hour >= 16 && hour < 19) return 'report';
  return null;
}

function toUtcMs(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** workingDays: 1=Monday ... 7=Sunday. */
export function isWorkingDay(
  date: string,
  cfg: { workingDays: number[]; holidays: string[] } = { workingDays: [1, 2, 3, 4, 5], holidays: [] },
): boolean {
  if (cfg.holidays.includes(date)) return false;
  const dow = new Date(toUtcMs(date)).getUTCDay(); // 0=Sunday
  return cfg.workingDays.includes(dow === 0 ? 7 : dow);
}

/** to - from, in days. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 86_400_000);
}
