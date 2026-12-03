/** Only the PM may sign in. Reads PM_EMAIL lazily so importing never throws. */
export function isAllowedEmail(email: string | null | undefined): boolean {
  const pm = process.env.PM_EMAIL;
  if (!email || !pm) return false;
  return email.trim().toLowerCase() === pm.trim().toLowerCase();
}
