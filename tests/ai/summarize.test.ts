import { describe, expect, it } from 'vitest';
import { CLAUDE_MODEL, summarizeRisks } from '@/ai/summarize';
import type { DailyReportData } from '@/domain/report';

const data: DailyReportData = { date: '2026-12-03', projects: [], aiSummary: 'x' };
const fake = (create: (...a: unknown[]) => Promise<unknown>) => ({ messages: { create } }) as never;

describe('summarizeRisks', () => {
  it('returns null when client throws', async () => {
    expect(await summarizeRisks(fake(async () => { throw new Error('x'); }), data)).toBeNull();
  });
  it('returns trimmed text, passes model/max_tokens, omits aiSummary', async () => {
    let body: any;
    const out = await summarizeRisks(
      fake(async (b) => { body = b; return { content: [{ type: 'text', text: '  - a \n' }] }; }),
      data,
    );
    expect(out).toBe('- a');
    expect(body.model).toBe(CLAUDE_MODEL);
    expect(body.max_tokens).toBe(400);
    expect(body.messages[0].content).not.toContain('"aiSummary"');
  });
  it('returns null on empty text', async () => {
    expect(await summarizeRisks(fake(async () => ({ content: [] })), data)).toBeNull();
  });
});
