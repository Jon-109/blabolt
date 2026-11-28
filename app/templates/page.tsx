import type { Metadata } from 'next';

import TemplatesHubClient from './TemplatesHubClient';

export const metadata: Metadata = {
  title: 'Template Workspace',
  description: 'Access your purchased lender-ready financial template workflows.',
  robots: { index: false, follow: false },
};

export default function TemplatesWorkspacePage() {
  return <TemplatesHubClient />;
}
