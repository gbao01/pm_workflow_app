import { after, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { isAllowedEmail } from '@/lib/allowed-email';
import { handleTick } from '@/jobs/tick';
import { makeDeps } from '@/jobs/make-deps';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const session = await auth();
  if (!isAllowedEmail(session?.user?.email)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  let slot: unknown;
  try {
    slot = ((await req.json()) as { slot?: unknown })?.slot;
  } catch {
    slot = undefined;
  }
  if (slot !== 'morning' && slot !== 'report') {
    return NextResponse.json({ error: 'slot không hợp lệ' }, { status: 400 });
  }
  after(async () => {
    try {
      const result = await handleTick(makeDeps(), { slot });
      console.log('[tick]', JSON.stringify(result));
    } catch (err) {
      console.error('manual run failed', err);
    }
  });
  return NextResponse.json({ accepted: true }, { status: 202 });
}
