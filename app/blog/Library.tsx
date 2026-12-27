'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Calculator, LayoutGrid, List, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PostSummary } from '@/lib/articles';

const normalize = (value: string) => value.toLowerCase()
  .replace(/(\d),(\d{3})\b/g, '$1$2')
  .replace(/\b(\d+)k\b/g, (_, amount: string) => `${amount}000`)
  .replace(/\bp\s*&\s*l\b/g, 'profit and loss')
  .replace(/\b7\s*\(?a\b\)?/g, '7a')
  .replace(/\bk[- ]?1\b/g, 'k1')
  .replace(/[^a-z0-9]+/g, ' ').trim();

export default function Library({ posts }: { posts: PostSummary[] }) {
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('All topics');
  const [path, setPath] = useState('');
  const [interactive, setInteractive] = useState(false);
  const [compact, setCompact] = useState(false);
  const filtered = Boolean(query || path || interactive || topic !== 'All topics');
  const reset = () => {
    setQuery('');
    setTopic('All topics');
    setPath('');
    setInteractive(false);
  };
  const paths = [...new Set(posts.map(post => post.path).filter(Boolean))];
  const topics = ['All topics', ...new Set(posts.map(post => post.topic))];
  const index = useMemo(() => posts.map(post => normalize([post.title, post.description, post.topic, post.path, post.keywords].join(' '))), [posts]);
  const terms = normalize(query).split(' ').filter(Boolean);
  const visible = posts.filter((post, i) =>
    (topic === topics[0] || post.topic === topic) && (!path || post.path === path)
    && (!interactive || post.interactive) && terms.every(term => index[i]?.includes(term)));

  return (
    <>
      <header className="home-dossier-bg relative bg-[#071824] px-5 pb-12 pt-6 text-center text-white sm:pb-16 sm:pt-14">
        <p className="text-xs font-bold uppercase tracking-[.21em] text-amber-300">The lending fieldbook</p>
        <h1 className="my-3 font-serif text-3xl leading-tight tracking-tight sm:my-4 sm:text-6xl">Small business loan articles</h1>
        <p className="mx-auto max-w-xl text-sm leading-6 text-slate-200 sm:text-base sm:leading-7"><span className="hidden sm:inline">From your first payment estimate to the closing table. </span>Explore {posts.length} articles and {paths.length} reading paths with worked business examples.</p>
      </header>
      <section aria-label="Article library" className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
        <label className="relative mx-auto -mt-7 flex max-w-2xl items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 shadow-lg shadow-slate-900/5 focus-within:ring-2 focus-within:ring-cyan-700">
          <Search aria-hidden className="shrink-0 text-cyan-800" />
          <input type="search" aria-label="Search articles" placeholder="Try SBA 7(a), cover letter, DSCR..." value={query} onChange={e => setQuery(e.target.value)} className="h-14 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-slate-500" />
        </label>
        <div aria-label="Filter by topic" role="group" className="mx-auto my-3 flex max-w-4xl items-center gap-2 overflow-x-auto py-1 sm:my-5 sm:flex-wrap sm:justify-center">
          {topics.map(label => (
            <button key={label} aria-pressed={topic === label} onClick={event => {
              setTopic(label);
              event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }}
              className="min-h-11 shrink-0 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold hover:border-cyan-800 aria-pressed:border-cyan-900 aria-pressed:bg-cyan-900 aria-pressed:text-white">
              {label}
            </button>
          ))}
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-2 border-y border-slate-200 py-3 sm:mb-6 sm:gap-3 sm:py-4">
          <select aria-label="Reading path" value={path} onChange={e => setPath(e.target.value)}
            className="min-h-11 w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-cyan-950 sm:w-auto">
            <option value="">All reading paths</option>
            {paths.map(name => <option key={name}>{name}</option>)}
          </select>
          <button type="button" aria-pressed={interactive} onClick={() => setInteractive(!interactive)}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-cyan-800 px-3 text-sm font-semibold text-cyan-900 aria-pressed:bg-cyan-900 aria-pressed:text-white">
            <Calculator size={17} />Interactive only
          </button>
          {filtered && <button onClick={reset} className="min-h-11 text-sm font-semibold text-cyan-900 underline">Reset filters</button>}
          <div className="ml-auto flex items-center justify-between gap-2 sm:gap-4">
            <p role="status" className="text-sm text-slate-600">{visible.length} {visible.length === 1 ? 'article' : 'articles'}</p>
            <div className="flex rounded-lg border border-slate-300 bg-white p-1">
              <button aria-label="Grid view" aria-pressed={!compact} onClick={() => setCompact(false)} className="rounded p-2 aria-pressed:bg-cyan-950 aria-pressed:text-white"><LayoutGrid size={19} /></button>
              <button aria-label="List view" aria-pressed={compact} onClick={() => setCompact(true)} className="rounded p-2 aria-pressed:bg-cyan-950 aria-pressed:text-white"><List size={19} /></button>
            </div>
          </div>
        </div>
        {!visible.length && <div className="py-10 text-center">
          <h2 className="text-xl font-bold">No articles match those filters.</h2>
          <button onClick={reset} className="p-3 font-bold text-cyan-900 underline">Show all articles</button>
        </div>}
        <div className={compact ? 'divide-y divide-slate-200' : 'grid gap-6 sm:grid-cols-2 lg:grid-cols-3'}>
          {visible.map((post, index) => {
            const featured = !filtered && index === 0;
            if (compact) return (
              <Link key={post.slug} prefetch={false} href={`/blog/${post.slug}`} className="group flex items-center justify-between gap-4 py-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-cyan-800">{post.topic} &middot; {post.minutes} min{post.interactive && ' · Interactive'}</p>
                  <h2 className="mt-1 font-serif text-xl group-hover:underline">{post.title}</h2>
                </div>
                <ArrowRight size={18} className="shrink-0 text-cyan-900" />
              </Link>
            );
            return (
              <Link key={post.slug} prefetch={false} href={`/blog/${post.slug}`} className={`group overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-lg ${featured ? 'col-span-full grid items-center md:grid-cols-2' : ''}`}>
                <Image src={post.image} width={1200} height={630} alt="" priority={featured}
                  sizes={featured ? '(min-width: 768px) 560px, 100vw' : '(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw'}
                  className="aspect-[1200/630] w-full object-cover" />
                <div className={featured ? 'p-6 lg:p-9' : 'p-5'}>
                  <p className="text-xs font-bold uppercase tracking-wider text-cyan-800">{featured && 'Featured / '}{post.topic} &middot; {post.minutes} min read</p>
                  <h2 className={`mt-3 font-serif leading-tight tracking-tight group-hover:text-cyan-800 ${featured ? 'text-3xl lg:text-4xl' : 'text-2xl'}`}>{post.title}</h2>
                  <p className="mt-3 text-[15px] leading-6 text-slate-600">{post.description}</p>
                  <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-cyan-900">{post.interactive ? 'Read and calculate' : 'Read article'} <ArrowRight size={16} /></span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </>
  );
}
