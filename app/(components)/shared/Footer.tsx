'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';

import ContactFormModal from '@/app/(components)/shared/ContactFormModal';

const serviceLinks = [
  { href: '/cash-flow-analysis', label: 'Cash Flow Analysis' },
  { href: '/loan-services', label: 'Loan Packaging' },
  { href: '/loan-brokering', label: 'Loan Brokering' },
  { href: '/services/templates-bundle', label: 'Templates Bundle' },
  { href: '/partner', label: 'Partner Portfolio OS' },
];

const resourceLinks = [
  { href: '/sba-7a-loans', label: 'SBA 7(a) Guide' },
  { href: '/loan-guides', label: 'Loan Guides' },
  { href: '/loan-payment-calculator', label: 'Payment Calculator' },
  { href: '/blog', label: 'Blog' },
  { href: '/faq', label: 'FAQ' },
];

const legalLinks = [
  { href: '/privacy-policy', label: 'Privacy Policy' },
  { href: '/terms-of-service', label: 'Terms of Service' },
];

const Footer = () => {
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const pathname = usePathname();

  if (pathname.startsWith('/report/print/') || pathname.startsWith('/report/template/')) return null;

  return (
    <footer className="mt-auto border-t border-slate-800 bg-[#071824] text-white">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-[1.25fr_0.8fr_0.8fr_0.65fr_1fr]">
          <div>
            <h3 className="text-lg font-black tracking-tight">Business Lending Advocate</h3>
            <p className="mt-3 max-w-sm text-sm leading-6 text-slate-400">
              The pre-underwriting operating system for business lending. Structure borrower evidence, cash flow, documents, lender narratives, and partner portfolio visibility before underwriting begins.
            </p>
            <Link href="/#loan-readiness-check" className="mt-4 inline-flex items-center gap-2 text-sm font-extrabold text-amber-300 transition hover:text-amber-200">
              Run free borrower analysis <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div>
            <h3 className="text-sm font-black uppercase tracking-[0.14em] text-slate-300">Services</h3>
            <ul className="mt-3 space-y-2">
              {serviceLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-slate-400 transition-colors hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-black uppercase tracking-[0.14em] text-slate-300">Resources</h3>
            <ul className="mt-3 space-y-2">
              {resourceLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-slate-400 transition-colors hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-black uppercase tracking-[0.14em] text-slate-300">Legal</h3>
            <ul className="mt-3 space-y-2">
              {legalLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-slate-400 transition-colors hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-black uppercase tracking-[0.14em] text-slate-300">Contact</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-400">
              <li>
                <a href="mailto:jonathan@businesslendingadvocate.com" className="transition-colors hover:text-white">jonathan@businesslendingadvocate.com</a>
              </li>
              <li>
                <a href="tel:210-370-7402" className="transition-colors hover:text-white">210-370-7402</a>
              </li>
              <li>
                <button type="button" onClick={() => setIsContactModalOpen(true)} className="text-left text-sm text-slate-400 transition-colors hover:text-white">
                  Contact form
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-9 flex flex-col gap-2 border-t border-white/10 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {new Date().getFullYear()} Business Lending Advocate. All rights reserved.</p>
          <p>Educational and workflow software. Lenders make independent credit decisions.</p>
        </div>
      </div>
      <ContactFormModal isOpen={isContactModalOpen} onClose={() => setIsContactModalOpen(false)} source="footer-funding-interest" />
    </footer>
  );
};

export default Footer;
