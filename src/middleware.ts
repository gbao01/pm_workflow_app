import { NextResponse } from 'next/server';
import { auth } from '@/auth';

export default auth((req) => {
  if (!req.auth) {
    const url = new URL('/login', req.nextUrl.origin);
    url.searchParams.set('callbackUrl', req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
});

// /api/cron/tick, /api/auth/* and /login stay public.
export const config = { matcher: ['/settings/:path*', '/reports/:path*'] };
