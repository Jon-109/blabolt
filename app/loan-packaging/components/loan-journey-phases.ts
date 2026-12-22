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
    description: 'Tell us how much you need and why. See what to check before applying.',
    access: 'free',
    icon: BarChart3,
  },
  {
    id: 'validate',
    title: 'Validate Cash Flow',
    shortTitle: 'Validate Cash Flow',
    description: 'Compare money available each month with current debts and the new payment.',
    access: 'free',
    icon: FileCheck2,
  },
  {
    id: 'documents',
    title: 'Documents + Templates',
    shortTitle: 'Documents',
    description: 'See which records to gather and which financial forms to fill out.',
    access: 'locked',
    icon: FileText,
  },
  {
    id: 'cover-letter',
    title: 'Cover Letter',
    shortTitle: 'Cover Letter',
    description: 'Explain how you will use the money and how your business will repay it.',
    access: 'locked',
    icon: FileText,
  },
  {
    id: 'deliver',
    title: 'Deliver + Find A Deal',
    shortTitle: 'Deliver',
    description: 'Share your file yourself or ask a broker to contact lenders for you.',
    access: 'locked',
    icon: Handshake,
  },
];
