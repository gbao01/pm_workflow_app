import Link from 'next/link';
import { auth, signOut } from '@/auth';
import { requirePm } from '@/lib/require-pm';

export const dynamic = 'force-dynamic';

export default async function PmLayout({ children }: { children: React.ReactNode }) {
  await requirePm();
  const session = await auth();
  return (
    <>
      <nav className="nav">
        <Link href="/settings">Cài đặt</Link>
        <Link href="/reports">Báo cáo</Link>
        <span className="spacer" />
        <span>{session?.user?.email}</span>
        <form
          action={async () => {
            'use server';
            await signOut({ redirectTo: '/login' });
          }}
        >
          <button type="submit">Đăng xuất</button>
        </form>
      </nav>
      <main>{children}</main>
    </>
  );
}
