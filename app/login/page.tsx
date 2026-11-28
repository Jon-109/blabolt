import type { Metadata } from 'next';

import LoginClient from './LoginClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign In | Business Lending Advocate',
  description: 'Sign in to continue your Business Lending Advocate workspace.',
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return <LoginClient />;
}
