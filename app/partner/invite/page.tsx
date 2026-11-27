import { Suspense } from 'react';
import { PartnerInviteAcceptanceClient } from './PartnerInviteAcceptanceClient';

export const dynamic = 'force-dynamic';

export default function PartnerInvitePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[linear-gradient(180deg,#eef4ff_0%,#f8fbff_100%)] px-4 py-12">
      <Suspense fallback={<div className="rounded-3xl bg-white p-8 text-sm text-slate-600 shadow-xl">Loading invitation...</div>}>
        <PartnerInviteAcceptanceClient />
      </Suspense>
    </main>
  );
}
