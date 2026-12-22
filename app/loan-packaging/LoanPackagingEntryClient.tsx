'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import { supabase } from '@/supabase/helpers/client';
import BorrowerJourneyWorkspace from './components/BorrowerJourneyWorkspace';
import LoanPackagingDashboardClient from './LoanPackagingDashboardClient';

type Props = {
  headingClassName: string;
  bodyClassName: string;
  pendingCheckoutSessionId?: string | null;
};

type EntryState =
  | { status: 'loading' }
  | {
      status: 'ready';
      accessToken: string | null;
      userId: string | null;
      isAuthenticated: boolean;
      canAccessLoanPackaging: boolean;
      canAccessTemplates: boolean;
      isAdmin: boolean;
    };

export default function LoanPackagingEntryClient({
  headingClassName,
  bodyClassName,
  pendingCheckoutSessionId = null,
}: Props) {
  const adminClientId = useSearchParams().get('adminClientId');
  const [entryState, setEntryState] = useState<EntryState>({ status: 'loading' });
  const [checkoutActivationTimedOut, setCheckoutActivationTimedOut] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function fetchAccess(accessToken: string): Promise<{ canAccessLoanPackaging: boolean; canAccessTemplates: boolean; isAdmin: boolean }> {
      try {
        const response = await fetch('/api/access/me', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const payload = response.ok ? await response.json() : null;
        return {
          canAccessLoanPackaging: Boolean(payload?.canAccessLoanPackaging),
          canAccessTemplates: Boolean(payload?.canAccessTemplates),
          isAdmin: Boolean(payload?.isAdmin),
        };
      } catch {
        return { canAccessLoanPackaging: false, canAccessTemplates: false, isAdmin: false };
      }
    }

    async function confirmPendingCheckout(accessToken: string): Promise<void> {
      if (!pendingCheckoutSessionId) return;
      try {
        await fetch('/api/checkout/confirm-session', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ sessionId: pendingCheckoutSessionId }),
        });
      } catch {
        // The webhook/polling path below still handles confirmation if this direct confirmation fails.
      }
    }

    async function initialize() {
      const { data } = await supabase.auth.getSession();
      const session = data.session;

      if (!session?.access_token) {
        if (!cancelled) {
          setEntryState({
            status: 'ready',
            accessToken: null,
            userId: null,
            isAuthenticated: false,
            canAccessLoanPackaging: false,
            canAccessTemplates: false,
            isAdmin: false,
          });
        }
        return;
      }

      await confirmPendingCheckout(session.access_token);
      const initialAccess = await fetchAccess(session.access_token);
      if (cancelled) return;

      setEntryState({
        status: 'ready',
        accessToken: session.access_token,
        userId: session.user.id,
        isAuthenticated: true,
        canAccessLoanPackaging: initialAccess.canAccessLoanPackaging,
        canAccessTemplates: initialAccess.canAccessTemplates,
        isAdmin: initialAccess.isAdmin,
      });

      if (!pendingCheckoutSessionId || initialAccess.canAccessLoanPackaging) return;
      setCheckoutActivationTimedOut(false);

      for (let attempt = 0; attempt < 8; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
        if (cancelled) return;
        const access = await fetchAccess(session.access_token);
        if (!access.canAccessLoanPackaging) continue;
        if (!cancelled) {
          setEntryState({
            status: 'ready',
            accessToken: session.access_token,
            userId: session.user.id,
            isAuthenticated: true,
            canAccessLoanPackaging: true,
            canAccessTemplates: access.canAccessTemplates,
            isAdmin: access.isAdmin,
          });
        }
        return;
      }
      if (!cancelled) {
        setCheckoutActivationTimedOut(true);
      }
    }

    void initialize();
    return () => {
      cancelled = true;
    };
  }, [pendingCheckoutSessionId]);

  if (entryState.status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <div className="flex items-center gap-3 text-lg">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Preparing your loan workspace...</span>
        </div>
      </div>
    );
  }

  const adminPreviewMode = Boolean(adminClientId && entryState.isAdmin);
  if (adminClientId && !adminPreviewMode) {
    return <p role="alert" className="mx-auto max-w-xl p-8">This client workspace requires administrator access. Sign in as an administrator or exit client preview.</p>;
  }

  if (entryState.canAccessLoanPackaging || adminPreviewMode) {
    return (
      <LoanPackagingDashboardClient
        key={adminPreviewMode ? adminClientId : 'self'}
        headingClassName={headingClassName}
        bodyClassName={bodyClassName}
        pendingCheckoutSessionId={pendingCheckoutSessionId}
        accessVerified
        adminPreviewAllowed={adminPreviewMode}
      />
    );
  }

  return (
    <BorrowerJourneyWorkspace
      accessToken={entryState.accessToken}
      userId={entryState.userId}
      isAuthenticated={entryState.isAuthenticated}
      headingClassName={headingClassName}
      bodyClassName={bodyClassName}
      paymentPending={Boolean(pendingCheckoutSessionId && entryState.isAuthenticated)}
      paymentActivationTimedOut={checkoutActivationTimedOut}
      canAccessTemplates={entryState.canAccessTemplates}
    />
  );
}
