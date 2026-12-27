'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { trackCtaClick } from '@/lib/analytics';

const ContactFormModal = dynamic(() => import('@/app/(components)/shared/ContactFormModal'));

export default function SbaInquiry({ slug, question }: { slug: string; question: string }) {
  const [open, setOpen] = useState(false);
  const label = 'Ask about an SBA 7(a) loan';
  return (
    <>
      <button type="button" aria-haspopup="dialog"
        className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-amber-300 px-4 py-3 text-left font-bold text-slate-950 hover:bg-amber-200"
        onClick={() => {
          setOpen(true);
          trackCtaClick({ page_template: 'blog_article', section_id: slug, cta_id: 'sba_7a_inquiry', cta_label: label });
        }}>
        <MessageCircle size={18} className="shrink-0" /> {label}
      </button>
      {open && <ContactFormModal isOpen onClose={() => setOpen(false)} source={`/blog/${slug}`} sbaQuestion={question} />}
    </>
  );
}
