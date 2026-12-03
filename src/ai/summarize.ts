import type Anthropic from '@anthropic-ai/sdk';
import type { DailyReportData } from '@/domain/report';

export const CLAUDE_MODEL = 'claude-sonnet-4-5';

const INSTRUCTION =
  'Viết tối đa 3 gạch đầu dòng tiếng Việt nêu rủi ro lớn nhất cho tiến độ, mỗi dòng ≤ 25 từ, không lặp lại số liệu đã có, không chào hỏi.';

export async function summarizeRisks(
  client: Pick<Anthropic, 'messages'>,
  data: DailyReportData,
): Promise<string | null> {
  try {
    const { aiSummary: _omit, ...rest } = data;
    void _omit;
    const res = await client.messages.create(
      {
        model: CLAUDE_MODEL,
        max_tokens: 400,
        messages: [{ role: 'user', content: `${INSTRUCTION}\n\n${JSON.stringify(rest)}` }],
      },
      { signal: AbortSignal.timeout(20_000) },
    );
    const text = res.content
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('')
      .trim();
    return text === '' ? null : text;
  } catch {
    return null;
  }
}
