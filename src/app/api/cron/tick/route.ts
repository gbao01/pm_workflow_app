import { timingSafeEqual } from 'node:crypto';
import { after, NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { handleTick } from '@/jobs/tick';
import { makeDeps } from '@/jobs/make-deps';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

function authorized(req: Request, secret: string): boolean {
  const header = req.headers.get('authorization') ?? '';
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  let secret: string;
  try {
    secret = env.CRON_SECRET;
  } catch {
    console.error('[tick] CRON_SECRET chưa được cấu hình — đặt biến môi trường CRON_SECRET rồi deploy lại');
    return NextResponse.json({ error: 'CRON_SECRET chưa được cấu hình' }, { status: 500 });
  }
  if (!authorized(req, secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  after(async () => {
    try {
      const result = await handleTick(makeDeps());
      console.log('[tick]', JSON.stringify(result));
    } catch (err) {
      console.error('cron tick failed', err);
    }
  });
  return NextResponse.json({ accepted: true }, { status: 202 });
}
