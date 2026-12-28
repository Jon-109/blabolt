'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, LogOut, ShieldCheck } from 'lucide-react';
import { supabase } from '@/supabase/helpers/client';
import { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import AddClientButton from './AddClientButton';

const KNOWN_ADMIN_EMAILS = new Set([
  'jonathan@businesslendingadvocate.com',
  'rosantina@businesslendingadvocate.com',
  'jonathanfaranda@gmail.com',
]);

function isKnownAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return KNOWN_ADMIN_EMAILS.has(email.toLowerCase());
}

function prettifyName(raw: string): string {
  return raw
    .trim()
    .replace(/[._-]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function getDisplayName(user: User | null): string | null {
  if (!user) return null;

  const meta = user.user_metadata ?? {};
  const candidate =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (typeof meta.preferred_username === 'string' && meta.preferred_username) ||
    (typeof user.email === 'string' ? user.email.split('@')[0] : null);

  if (!candidate) return null;
  const fullName = prettifyName(candidate);
  const firstName = fullName.split(' ')[0]?.trim();
  return firstName || fullName;
}

async function syncServerSession(session: Session | null) {
  if (!session?.access_token || !session.refresh_token) {
    return;
  }

  await fetch('/api/auth/session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
    }),
  }).catch(() => undefined);
}

async function clearServerSession() {
  await fetch('/api/auth/session', {
    method: 'DELETE',
  }).catch(() => undefined);
}

const Header = () => {
  const router = useRouter();
  const pathname = usePathname() ?? '';

  const isPackagingWorkspace =
    pathname === '/templates' ||
    pathname.startsWith('/templates/') ||
    pathname === '/loan-packaging' ||
    pathname.startsWith('/loan-packaging/');

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasTemplatesAccess, setHasTemplatesAccess] = useState(false);
  const [hasLoanPackagingAccess, setHasLoanPackagingAccess] = useState(false);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const checkAccessStatus = useCallback(async (fallbackAdmin = false, fallbackLoggedIn = false) => {
    try {
      const res = await fetch('/api/access/me', { cache: 'no-store' });
      if (!res.ok) {
        setIsLoggedIn(fallbackLoggedIn);
        setIsAdmin(fallbackAdmin);
        setHasTemplatesAccess(false);
        setHasLoanPackagingAccess(false);
        return;
      }

      const json = await res.json();
      setIsLoggedIn(Boolean(json?.isAuthenticated) || fallbackLoggedIn);
      setIsAdmin(Boolean(json?.isAdmin) || fallbackAdmin);
      setHasTemplatesAccess(Boolean(json?.canAccessTemplates));
      setHasLoanPackagingAccess(Boolean(json?.canAccessLoanPackaging));
    } catch {
      setIsLoggedIn(fallbackLoggedIn);
      setIsAdmin(fallbackAdmin);
      setHasTemplatesAccess(false);
      setHasLoanPackagingAccess(false);
    }
  }, []);

  const applyUserState = useCallback(async (user: User | null) => {
    if (!user) {
      setIsLoggedIn(false);
      setIsAdmin(false);
      setHasTemplatesAccess(false);
      setHasLoanPackagingAccess(false);
      setDisplayName(null);
      return;
    }

    const localAdmin = isKnownAdminEmail(user.email);
    setIsLoggedIn(true);
    setIsAdmin(localAdmin);
    setDisplayName(getDisplayName(user));
    await checkAccessStatus(localAdmin, true);
  }, [checkAccessStatus]);

  useEffect(() => {
    const checkUser = async () => {
      setIsLoading(true);
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data?.session?.user) {
          setDisplayName(null);
          await checkAccessStatus(false, false);
        } else {
          await syncServerSession(data.session);
          await applyUserState(data.session.user);
        }
      } catch {
        await applyUserState(null);
      } finally {
        setIsLoading(false);
      }
    };

    checkUser();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (event: AuthChangeEvent, session: Session | null) => {
        if (event === 'SIGNED_IN' && session?.user) {
          await syncServerSession(session);
          await applyUserState(session.user);
        } else if (event === 'SIGNED_OUT') {
          await clearServerSession();
          await applyUserState(null);
        }
      },
    );

    return () => {
      authListener?.subscription.unsubscribe();
    };
  }, [applyUserState, checkAccessStatus]);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    await clearServerSession();
    setIsMobileMenuOpen(false);
    router.push('/login');
  };

  const greeting = useMemo(() => {
    if (!displayName) return 'Hi';
    return `Hi, ${displayName}`;
  }, [displayName]);

  const templatesNavHref = '/templates';
  const templatesNavLabel = 'My Templates';
  const loanPackagingNavHref = '/loan-packaging';
  const loanPackagingNavLabel = 'Loan Workspace';

  if (pathname.startsWith('/report/print/') || pathname.startsWith('/report/template/')) return null;

  return (
    <header className="fixed top-0 left-0 right-0 z-50 border-b border-slate-200 bg-white">
      <nav className={`mx-auto flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8 ${isAdmin && isPackagingWorkspace ? 'max-w-[1600px]' : 'max-w-7xl'}`}>
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center" id="header-logo-link">
            <Image
              src="/images/BusLendAdv_Final_4c.jpg"
              alt="Business Lending Advisors Logo"
              width={150}
              height={58}
              className="object-contain"
              priority
            />
          </Link>
        </div>

        <button
          className="lg:hidden flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          aria-label="Open navigation menu"
          id="header-mobile-menu-open"
          onClick={() => setIsMobileMenuOpen(true)}
        >
          <span className="sr-only">Open navigation menu</span>
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        <div className="hidden items-center gap-1.5 lg:flex">
          {isPackagingWorkspace ? (
            <>
              {hasTemplatesAccess ? (
                <Link
                  href={templatesNavHref}
                  className="rounded-full bg-gradient-to-r from-slate-900 to-sky-900 px-5 py-2 text-sm font-semibold text-white shadow-md transition hover:from-slate-800 hover:to-sky-800"
                  id="header-link-my-templates"
                >
                  {templatesNavLabel}
                </Link>
              ) : null}
              <Link
                href={loanPackagingNavHref}
                className={
                  hasLoanPackagingAccess
                    ? 'rounded-full bg-gradient-to-r from-slate-900 to-sky-900 px-5 py-2 text-sm font-semibold text-white shadow-md transition hover:from-slate-800 hover:to-sky-800'
                    : 'rounded-full border border-slate-900 bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700'
                }
                id="header-link-loan-packaging"
              >
                {loanPackagingNavLabel}
              </Link>
            </>
          ) : (
            <>
              {hasTemplatesAccess ? (
                <Link
                  href={templatesNavHref}
                  className="rounded-full bg-gradient-to-r from-slate-900 to-sky-900 px-5 py-2 text-sm font-semibold text-white shadow-md transition hover:from-slate-800 hover:to-sky-800"
                  id="header-link-my-templates"
                >
                  {templatesNavLabel}
                </Link>
              ) : null}
              {!isLoggedIn && (
                <Link href="/blog" className="rounded-full px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
                  Business Loan Blog
                </Link>
              )}
              <Link
                href="/sba-7a-loans"
                className="rounded-full px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
                id="header-link-sba-loans"
              >
                SBA 7(a)
              </Link>
              {hasLoanPackagingAccess ? (
                <Link
                  href={loanPackagingNavHref}
                  className="rounded-full bg-gradient-to-r from-slate-900 to-sky-900 px-5 py-2 text-sm font-semibold text-white shadow-md transition hover:from-slate-800 hover:to-sky-800"
                  id="header-link-loan-packaging"
                >
                  {loanPackagingNavLabel}
                </Link>
              ) : (
                <Link
                  href="/loan-packaging"
                  className="rounded-full bg-gradient-to-r from-slate-900 to-sky-900 px-5 py-2 text-sm font-semibold text-white shadow-md transition hover:from-slate-800 hover:to-sky-800"
                  id="header-link-loan-services"
                >
                  Loan Workspace
                </Link>
              )}
            </>
          )}

          {isLoading ? (
            <div className="ml-2 h-10 w-28 animate-pulse rounded-full bg-slate-100" />
          ) : isLoggedIn ? (
            <div className="ml-2 flex items-center gap-2">
              {isAdmin ? (
                <>
                  <Link
                    href="/admin"
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-black text-emerald-800 transition hover:bg-emerald-100"
                    id="header-link-admin-dashboard"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Admin
                  </Link>
                  <AdminClientPreviewSelect compact />
                  {isPackagingWorkspace && <AddClientButton />}
                </>
              ) : null}
              <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-2 py-1 shadow-sm">
                <span className={`max-w-40 truncate rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700 ${isAdmin ? 'hidden xl:block' : ''}`}>{greeting}</span>
                <button
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
                  id="header-button-logout"
                >
                  <LogOut className="h-4 w-4" />
                  Log Out
                </button>
              </div>
            </div>
          ) : (
            <Link
              href="/login"
              className="ml-2 rounded-full border border-slate-900 px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-900 hover:text-white"
              id="header-link-login"
            >
              Login / Sign Up
            </Link>
          )}
        </div>

        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm lg:hidden" aria-modal="true" role="dialog">
            <div className="relative flex h-full w-4/5 max-w-xs flex-col overflow-y-auto rounded-l-2xl bg-white shadow-2xl">
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/90 px-4 py-4 backdrop-blur">
                <Link href="/" onClick={() => setIsMobileMenuOpen(false)} className="flex items-center" id="header-mobile-logo-link">
                  <Image
                    src="/images/BusLendAdv_Final_4c.jpg"
                    alt="Business Lending Advisors Logo"
                    width={110}
                    height={42}
                    className="object-contain"
                    priority
                  />
                </Link>
                <button
                  className="rounded-lg border border-slate-200 p-2 text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  aria-label="Close navigation menu"
                  id="header-mobile-menu-close"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <nav className="flex flex-col gap-2 px-4 py-4">
                {isPackagingWorkspace ? (
                  <>
                    {isLoggedIn && isAdmin ? (
                      <MenuItem href="/admin" label="Admin" onClick={() => setIsMobileMenuOpen(false)} id="header-mobile-link-admin-dashboard" />
                    ) : null}
                    {hasTemplatesAccess ? (
                      <MenuItem
                        href={templatesNavHref}
                        label={templatesNavLabel}
                        onClick={() => setIsMobileMenuOpen(false)}
                        id="header-mobile-link-my-templates"
                      />
                    ) : null}
                    <MenuItem
                      href={loanPackagingNavHref}
                      label={loanPackagingNavLabel}
                      onClick={() => setIsMobileMenuOpen(false)}
                      id="header-mobile-link-loan-packaging"
                    />
                  </>
                ) : (
                  <>
                    {hasTemplatesAccess ? (
                      <MenuItem
                        href={templatesNavHref}
                        label={templatesNavLabel}
                        onClick={() => setIsMobileMenuOpen(false)}
                        id="header-mobile-link-my-templates"
                      />
                    ) : null}
                    <MenuItem href="/blog" label="Business Loan Blog" onClick={() => setIsMobileMenuOpen(false)} id="header-mobile-link-blog" />
                    <MenuItem
                      href="/sba-7a-loans"
                      label="SBA 7(a) Loans"
                      onClick={() => setIsMobileMenuOpen(false)}
                      id="header-mobile-link-sba-loans"
                    />
                    {hasLoanPackagingAccess ? (
                      <MenuItem
                        href={loanPackagingNavHref}
                        label={loanPackagingNavLabel}
                        onClick={() => setIsMobileMenuOpen(false)}
                        id="header-mobile-link-loan-packaging"
                      />
                    ) : (
                      <MenuItem href="/loan-packaging" label="Loan Workspace" onClick={() => setIsMobileMenuOpen(false)} id="header-mobile-link-loan-services" />
                    )}
                  </>
                )}

                {isLoggedIn && isAdmin ? (
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    <p className="mb-2 text-xs font-black uppercase tracking-[0.12em] text-emerald-800">Admin client preview</p>
                    <div className="flex items-start gap-2">
                      <AdminClientPreviewSelect mobile onSelect={() => setIsMobileMenuOpen(false)} />
                      <AddClientButton onCreated={() => setIsMobileMenuOpen(false)} />
                    </div>
                  </div>
                ) : null}

                {isLoggedIn ? (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-sm font-semibold text-slate-700">{greeting}</p>
                    <button
                      onClick={handleSignOut}
                      className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700"
                      id="header-mobile-button-logout"
                    >
                      <LogOut className="h-4 w-4" />
                      Log Out
                    </button>
                  </div>
                ) : (
                  <MenuItem href="/login" label="Login / Sign Up" onClick={() => setIsMobileMenuOpen(false)} id="header-mobile-link-login" />
                )}
              </nav>
            </div>
            <div className="flex-1" tabIndex={-1} aria-hidden="true" id="header-mobile-overlay" onClick={() => setIsMobileMenuOpen(false)} />
          </div>
        )}
      </nav>
    </header>
  );
};

type MenuItemProps = {
  href: string;
  label: string;
  onClick?: () => void;
  id?: string;
};

type AdminClientOption = {
  id: string;
  label: string;
  email: string | null;
  fullName?: string | null;
  businessName?: string | null;
  loanPurpose?: string | null;
  loanAmount?: number | null;
};

function formatPreviewLoanAmount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return 'No amount yet';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

const AdminClientPreviewSelect = ({ compact = false, mobile = false, onSelect }: { compact?: boolean; mobile?: boolean; onSelect?: () => void }) => {
  const router = useRouter();
  const pathname = usePathname() ?? '';
  const searchParams = useSearchParams();
  const selectedClientId = searchParams.get('adminClientId') ?? '';
  const [clients, setClients] = useState<AdminClientOption[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const mountedRef = useRef(false);
  const requestStartedRef = useRef(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target;
      if (target instanceof Node && !rootRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  useEffect(() => {
    setIsOpen(false);
  }, [selectedClientId, pathname]);

  const loadClients = useCallback(() => {
    if (requestStartedRef.current) return;
    requestStartedRef.current = true;
    setLoadingClients(true);
    setLoadError(false);

    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const response = await fetch('/api/admin/client-options', {
          cache: 'no-store',
          headers: data.session?.access_token
            ? { Authorization: `Bearer ${data.session.access_token}` }
            : undefined,
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error('Unable to load clients');
        }
        if (mountedRef.current) {
          setClients(Array.isArray(payload?.clients) ? payload.clients : []);
        }
      } catch {
        requestStartedRef.current = false;
        if (mountedRef.current) {
          setLoadError(true);
        }
      } finally {
        if (mountedRef.current) {
          setLoadingClients(false);
        }
      }
    })();
  }, []);

  useEffect(() => {
    if (selectedClientId && !mobile) {
      requestStartedRef.current = false;
      loadClients();
    }
  }, [loadClients, mobile, selectedClientId]);

  const handleClientChange = (clientId: string) => {
    setIsOpen(false);
    onSelect?.();
    router.push(clientId ? `/loan-packaging?adminClientId=${encodeURIComponent(clientId)}&phase=prequalify` : '/loan-packaging');
  };

  const selectedClient = clients.find((client) => client.id === selectedClientId) ?? null;
  const normalizedSearch = search.trim().toLowerCase();
  const visibleClients = normalizedSearch
    ? clients.filter((client) => [
      client.fullName,
      client.businessName,
      client.email,
      client.loanPurpose,
    ].some((value) => typeof value === 'string' && value.toLowerCase().includes(normalizedSearch)))
    : clients;
  const buttonLabel = selectedClient
    ? (selectedClient.fullName || selectedClient.businessName || selectedClient.email || 'Client preview')
    : selectedClientId
      ? 'Client preview'
      : 'Preview client';

  return (
    <div ref={rootRef} className={`${compact ? 'relative w-fit max-w-40' : ''} ${mobile ? 'relative min-w-0 flex-1' : ''}`}>
      <button
        type="button"
        onClick={() => {
          loadClients();
          setIsOpen((open) => !open);
        }}
        className={`flex h-9 w-full items-center justify-between gap-2 rounded-full border border-emerald-200 bg-white px-3 text-left text-xs font-bold text-emerald-900 shadow-sm outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 ${mobile ? 'h-11 rounded-lg text-sm' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label="Preview a client workspace"
        id={mobile ? 'header-mobile-select-admin-client-preview' : 'header-select-admin-client-preview'}
      >
        <span className="min-w-0 flex-1 truncate">{loadingClients && !clients.length ? 'Loading clients…' : buttonLabel}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen ? (
        <div className={mobile
          ? 'mt-2 overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-xl'
          : 'absolute right-0 top-full z-[80] mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl'
        }>
          <div className="border-b border-slate-200 bg-slate-50 p-2">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search clients"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              aria-label="Search client previews"
            />
          </div>
          <div className="max-h-80 overflow-y-auto p-1.5">
            <button
              type="button"
              onClick={() => handleClientChange('')}
              className={`w-full rounded-lg px-3 py-2.5 text-left text-sm font-bold transition ${!selectedClientId ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-slate-50'}`}
            >
              Exit client preview
            </button>
            {loadingClients ? <p className="px-3 py-4 text-sm font-semibold text-slate-500">Loading client workspaces…</p> : null}
            {!loadingClients && visibleClients.length === 0 ? <p className="px-3 py-4 text-sm font-semibold text-slate-500">No client matches that search.</p> : null}
            {!loadingClients ? visibleClients.map((client) => {
              const borrowerName = client.fullName || client.email || 'Unnamed borrower';
              const businessName = client.businessName || 'No business name yet';
              const loanPurpose = client.loanPurpose || 'No loan purpose yet';
              const selected = client.id === selectedClientId;

              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => handleClientChange(client.id)}
                  className={`mt-1 w-full rounded-xl border px-3 py-2.5 text-left transition ${selected ? 'border-emerald-300 bg-emerald-50' : 'border-transparent hover:border-slate-200 hover:bg-slate-50'}`}
                >
                  <span className="block truncate text-sm font-black text-slate-950">{borrowerName}</span>
                  <span className="mt-0.5 block truncate text-xs font-bold text-slate-700">{businessName}</span>
                  <span className="mt-1 block truncate text-[11px] font-semibold text-slate-500">
                    {loanPurpose} · {formatPreviewLoanAmount(client.loanAmount)}
                  </span>
                </button>
              );
            }) : null}
          </div>
          {loadError ? <p className="border-t border-rose-100 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">Client list unavailable. Close and try again.</p> : null}
        </div>
      ) : null}
    </div>
  );
};

const MenuItem = ({ href, label, onClick, id }: MenuItemProps) => (
  <Link
    href={href}
    className="rounded-lg border border-slate-200 bg-white px-3 py-3 text-lg font-semibold text-slate-700 transition hover:border-sky-200 hover:bg-sky-50 hover:text-sky-800"
    onClick={onClick}
    id={id}
  >
    {label}
  </Link>
);

export default Header;
