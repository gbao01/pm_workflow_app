import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { isAllowedEmail } from '@/lib/allowed-email';

// AUTH_SECRET / AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET are read from process.env by Auth.js.
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  pages: { signIn: '/login' },
  callbacks: {
    signIn: ({ user }) => isAllowedEmail(user.email),
  },
});
