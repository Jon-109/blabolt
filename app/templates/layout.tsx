import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function TemplatesLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p className="p-6">Loading templates...</p>}>{children}</Suspense>;
}
