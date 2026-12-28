'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, BookOpen, Calculator, ChevronLeft, ChevronRight, LayoutGrid, List, Search } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { PostSummary } from '@/lib/articles';

const normalize = (value: string) => value.toLowerCase()
  .replace(/(\d),(\d{3})\b/g, '$1$2')
  .replace(/\b(\d+)k\b/g, (_, amount: string) => `${amount}000`)
  .replace(/\bp\s*&\s*l\b/g, 'profit and loss')
  .replace(/\b7\s*\(?a\b\)?/g, '7a')
  .replace(/\bk[- ]?1\b/g, 'k1')
  .replace(/[^a-z0-9]+/g, ' ').trim();

const defaultSize = 12;

export default function Library({ posts }: { posts: PostSummary[] }) {
  const results = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(defaultSize);
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('All topics');
  const [path, setPath] = useState('');
  const [interactive, setInteractive] = useState(false);
  const [compact, setCompact] = useState(false);
  const filtered = Boolean(query || path || interactive || topic !== 'All topics');
  const reset = () => {
    setPage(1);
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

  const pageCount = Math.ceil(visible.length / size);
  const start = (page - 1) * size;
  const changePage = (next: number) => {
    setPage(next);
    results.current?.focus({ preventScroll: true });
    results.current?.scrollIntoView({ block: 'start' });
  };

  return (
    <>
      <header className="home-dossier-bg relative border-b-2 border-[#d5b467] bg-[#071824] text-white">
        <div className="relative mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 md:flex-row md:items-center md:justify-between md:py-7">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.18em] text-amber-200">
              <BookOpen size={16} aria-hidden />The lending fieldbook
              <span className="h-px w-10 bg-amber-200/60" />
            </p>
            <h1 className="mt-2 text-balance font-serif text-3xl leading-tight tracking-tight sm:text-4xl md:text-3xl lg:text-4xl xl:text-[42px]">
              Small Business Loans, <em className="text-amber-200">Explained</em>
            </h1>
            <p className="mt-2 max-w-xl text-pretty text-sm leading-5 text-slate-200 lg:text-[15px]">
              Learn how lenders review your application and what you can afford.
            </p>
          </div>
          <div className="shrink-0 md:w-2/5 md:max-w-md">
            <label className="flex items-center gap-2 rounded-lg bg-white px-3 text-slate-950 shadow-md focus-within:ring-2 focus-within:ring-amber-300">
              <Search size={18} aria-hidden className="shrink-0 text-cyan-800" />
              <input type="search" aria-label="Search articles" placeholder={`Search All ${posts.length} Articles`} value={query}
                onChange={e => { setQuery(e.target.value); setPage(1); }}
                className="h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-slate-500 sm:text-sm" />
            </label>
            <div className="mt-2 flex items-center gap-3 text-xs text-slate-300">
              Explore:
              {['SBA 7(a)', 'DSCR', 'Cash Flow'].map(term => (
                <button key={term} aria-label={`Search for ${term}`} onClick={() => { reset(); setQuery(term); }}
                  className="py-1 font-medium text-white underline decoration-cyan-400/60 underline-offset-4 hover:text-amber-200">
                  {term}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>
      <section aria-label="Article library" className="mx-auto max-w-7xl px-4 pb-8 sm:px-6">
        <div aria-label="Filter by topic" role="group" className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 py-3 sm:flex-wrap xl:gap-1 xl:tracking-tight">
          {topics.map(label => (
            <button key={label} aria-pressed={topic === label} onClick={event => {
              setTopic(label);
              setPage(1);
              event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }}
              className="min-h-9 shrink-0 rounded-full border border-slate-300 bg-white px-2.5 text-xs font-semibold hover:border-cyan-800 aria-pressed:border-cyan-900 aria-pressed:bg-cyan-900 aria-pressed:text-white sm:min-h-8 xl:px-2">
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 py-3 text-xs">
          <select aria-label="Reading path" value={path} onChange={e => { setPath(e.target.value); setPage(1); }}
            className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-cyan-950 sm:max-w-56">
            <option value="">All reading paths</option>
            {paths.map(name => <option key={name}>{name}</option>)}
          </select>
          <button type="button" aria-pressed={interactive} onClick={() => { setInteractive(!interactive); setPage(1); }}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-cyan-800 px-2 font-semibold text-cyan-900 aria-pressed:bg-cyan-900 aria-pressed:text-white">
            <Calculator size={15} />Interactive only
          </button>
          {filtered && <button onClick={reset} className="h-9 font-semibold text-cyan-900 underline">Reset filters</button>}
          <div className="ml-auto flex w-full items-center justify-between gap-2 sm:w-auto sm:gap-3">
            <p role="status" className="text-slate-600">{visible.length} {visible.length === 1 ? 'article' : 'articles'}</p>
            <select aria-label="Articles per page" value={size} onChange={e => { setSize(Number(e.target.value)); setPage(1); }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-cyan-950">
              {[defaultSize, 24, 48].map(n => <option key={n} value={n}>{n} per page</option>)}
              <option value={posts.length}>Show all</option>
            </select>
            <div className="flex rounded-lg border border-slate-300 bg-white p-0.5">
              <button aria-label="Grid view" aria-pressed={!compact} onClick={() => setCompact(false)} className="rounded p-1.5 aria-pressed:bg-cyan-950 aria-pressed:text-white"><LayoutGrid size={18} /></button>
              <button aria-label="List view" aria-pressed={compact} onClick={() => setCompact(true)} className="rounded p-1.5 aria-pressed:bg-cyan-950 aria-pressed:text-white"><List size={18} /></button>
            </div>
          </div>
        </div>
        {!visible.length && <div className="py-10 text-center">
          <h2 className="text-xl font-bold">No articles match those filters.</h2>
          <button onClick={reset} className="p-3 font-bold text-cyan-900 underline">Show all articles</button>
        </div>}
        <div ref={results} tabIndex={-1} role="group" aria-label={`Article results, page ${page}`}
          className={`scroll-mt-24 outline-none ${compact ? 'divide-y divide-slate-200' : 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'}`}>
          {visible.slice(start, start + size).map((post, index) => {
            const featured = !filtered && start === 0 && index === 0;
            if (compact) return (
              <Link key={post.slug} prefetch={false} href={`/blog/${post.slug}`} className="group flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-cyan-800">{featured && 'Featured / '}{post.topic} &middot; {post.minutes} min{post.interactive && ' · Interactive'}</p>
                  <h2 className="mt-1 font-serif text-lg leading-tight group-hover:underline">{post.title}</h2>
                </div>
                <ArrowRight size={18} className="shrink-0 text-cyan-900" />
              </Link>
            );
            return (
              <Link key={post.slug} prefetch={false} href={`/blog/${post.slug}`} className={`group flex flex-col overflow-hidden rounded-xl border transition-shadow hover:shadow-lg ${featured ? 'border-cyan-950 bg-cyan-950 text-white' : 'border-slate-200 bg-white'}`}>
                <Image src={post.image} width={1200} height={630} alt="" priority={featured}
                  sizes="(min-width: 1280px) 296px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                  className="aspect-[1200/630] w-full object-cover" />
                <div className="flex flex-1 flex-col p-4">
                  <p className={`text-[10px] font-bold uppercase tracking-wider ${featured ? 'text-amber-300' : 'text-cyan-800'}`}>{featured && 'Featured / '}{post.topic} &middot; {post.minutes} min read</p>
                  <h2 className="mt-2 font-serif text-xl leading-tight tracking-tight group-hover:underline">{post.title}</h2>
                  <p className={`mt-2 line-clamp-2 text-sm leading-5 ${featured ? 'text-cyan-50' : 'text-slate-600'}`}>{post.description}</p>
                  <span className={`mt-auto inline-flex items-center gap-2 pt-3 text-xs font-bold ${featured ? 'text-amber-300' : 'text-cyan-900'}`}>{post.interactive ? 'Read and calculate' : 'Read article'} <ArrowRight size={15} /></span>
                </div>
              </Link>
            );
          })}
        </div>
        {pageCount > 1 && (
          <nav aria-label="Article pages" className="mt-5 flex items-center justify-center gap-4 text-sm text-cyan-950">
            <button disabled={page === 1} onClick={() => changePage(page - 1)} className="flex h-10 items-center gap-1 font-semibold disabled:opacity-40"><ChevronLeft size={16} />Previous</button>
            <span aria-live="polite">Page {page} of {pageCount}</span>
            <button disabled={page === pageCount} onClick={() => changePage(page + 1)} className="flex h-10 items-center gap-1 font-semibold disabled:opacity-40">Next<ChevronRight size={16} /></button>
          </nav>
        )}
        <noscript>
          <ul className="mt-5 space-y-2 underline">
            {posts.slice(defaultSize).map(post => <li key={post.slug}><a href={`/blog/${post.slug}`}>{post.title}</a></li>)}
          </ul>
        </noscript>
      </section>
    </>
  );
}
