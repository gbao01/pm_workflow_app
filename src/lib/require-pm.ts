import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { isAllowedEmail } from '@/lib/allowed-email';

/** Server-side guard for actions and pages: redirects to the login page unless the PM is signed in. */
export async function requirePm(): Promise<string> {
  const session = await auth();
  const email = session?.user?.email;
  if (!isAllowedEmail(email)) redirect('/login');
  return email as string;
}
