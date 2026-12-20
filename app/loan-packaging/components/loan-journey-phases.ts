import { BarChart3, FileCheck2, FileText, Handshake, type LucideIcon } from 'lucide-react';

export type LoanJourneyPhase = 'prequalify' | 'validate' | 'documents' | 'cover-letter' | 'deliver';

export type LoanJourneyPhaseProgress = {
  percent?: number | null;
  detail?: string | null;
  complete?: boolean;
};

export type LoanJourneyPhaseDefinition = {
  id: LoanJourneyPhase;
  title: string;
  shortTitle: string;
  description: string;
  access: 'free' | 'locked' | 'included';
  icon: LucideIcon;
};

export const LOAN_JOURNEY_PHASES: LoanJourneyPhaseDefinition[] = [
  {
    id: 'prequalify',
    title: 'Pre-Qualify',
    shortTitle: 'Pre-Qualify',
    description: 'Answer a few plain-English questions and get a directional readiness recommendation.',
    access: 'free',
    icon: BarChart3,
  },
  {
    id: 'validate',
    title: 'Validate Cash Flow',
    shortTitle: 'Validate Cash Flow',
    description: 'Use the free bank-level analysis to test whether the numbers support the payment.',
    access: 'free',
    icon: FileCheck2,
  },
  {
    id: 'documents',
    title: 'Documents + Templates',
    shortTitle: 'Documents',
    description: 'Collect lender evidence and complete guided financial templates in one checklist.',
    access: 'locked',
    icon: FileText,
  },
  {
    id: 'cover-letter',
    title: 'Cover Letter',
    shortTitle: 'Cover Letter',
    description: 'Turn the numbers and use of funds into a clear lender-facing story.',
    access: 'locked',
    icon: FileText,
  },
  {
    id: 'deliver',
    title: 'Deliver + Find A Deal',
    shortTitle: 'Deliver',
    description: 'Download and share the package yourself, or use brokered lender outreach.',
    access: 'locked',
    icon: Handshake,
  },
];
