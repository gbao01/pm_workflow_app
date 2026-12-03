import { signIn } from '@/auth';

export default function LoginPage() {
  return (
    <main>
      <h1>Đăng nhập</h1>
      <form
        action={async () => {
          'use server';
          await signIn('google', { redirectTo: '/settings' });
        }}
      >
        <button type="submit">Đăng nhập bằng Google</button>
      </form>
    </main>
  );
}
