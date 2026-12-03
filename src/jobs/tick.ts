import Anthropic from '@anthropic-ai/sdk';
import { env } from '@/lib/env';
import { ictDate, isWorkingDay, resolveSlot, type Slot } from '@/lib/time';
import { getSettings } from '@/db/repo';
import { summarizeRisks } from '@/ai/summarize';
import type { DailyReportData } from '@/domain/report';
import type { Deps } from '@/jobs/deps';
import { runMorning } from '@/jobs/morning';
import { runReport } from '@/jobs/report';

export interface TickResult {
  slot: Slot | null;
  date: string;
  skippedReason?: 'no-slot' | 'non-working-day';
  result?: unknown;
}

export interface TickOpts {
  slot?: Slot;
  summarize?: (d: DailyReportData) => Promise<string | null>;
}

export async function handleTick(deps: Deps, opts: TickOpts = {}): Promise<TickResult> {
  const now = deps.now();
  const date = ictDate(now);
  const manual = opts.slot !== undefined;
  const slot = opts.slot ?? resolveSlot(now);
  if (!slot) return { slot: null, date, skippedReason: 'no-slot' };

  if (!manual) {
    const settings = await getSettings(deps.db);
    if (!isWorkingDay(date, { workingDays: settings.workingDays, holidays: settings.holidays })) {
      return { slot, date, skippedReason: 'non-working-day' };
    }
  }

  if (slot === 'morning') return { slot, date, result: await runMorning(deps, date) };

  const summarize =
    opts.summarize ?? ((d: DailyReportData) => summarizeRisks(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), d));
  return { slot, date, result: await runReport(deps, date, summarize) };
}
