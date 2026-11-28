import type { Metadata } from 'next';

import SBA413Client from './SBA413Client';

export const metadata: Metadata = {
  title: 'SBA Form 413 Workspace',
  description: 'Complete your SBA Form 413 personal financial statement workflow.',
  robots: { index: false, follow: false },
};

export default function SBA413Page() {
  return <SBA413Client />;
}
