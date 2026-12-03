import { timingSafeEqual } from 'node:crypto';
import { after, NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { handleTick } from '@/jobs/tick';
import { makeDeps } from '@/jobs/make-deps';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

function authorized(req: Request): boolean {
  const header = req.headers.get('authorization') ?? '';
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  after(async () => {
    try {
      await handleTick(makeDeps());
    } catch (err) {
      console.error('cron tick failed', err);
    }
  });
  return NextResponse.json({ accepted: true }, { status: 202 });
}
