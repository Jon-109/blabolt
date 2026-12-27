/* eslint react-refresh/only-export-components: ["warn", { "allowConstantExport": true, "allowExportNames": ["generateMetadata", "generateStaticParams"] }] */
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { articles, origin, summary, readingPaths } from '@/lib/articles';
import CaseMath from '../CaseMath';
import Worksheet from '../Worksheet';
import SbaInquiry from '../SbaInquiry';

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => articles.map(({ slug }) => ({ slug }));

async function getArticle({ params }: Props) {
  const { slug } = await params;
  return articles.find(post => post.slug === slug) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug, seoTitle: title, description, image, date, topic, alt } = await getArticle(props);
  const url = `${origin}/blog/${slug}`;
  return {
    title: title.length > 40 ? { absolute: title } : title, description, alternates: { canonical: url },
    openGraph: {
      type: 'article', title, description, url, publishedTime: date, section: topic,
      siteName: 'Business Lending Advocate', images: [{ url: image, width: 1200, height: 630, alt }],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function ArticlePage(props: Props) {
  const post = await getArticle(props);
  const { title, description, slug, topic, date, image, alt, sections, chart, action, sources, guide } = post;
  const url = `${origin}/blog/${slug}`;
  const org = { '@type': 'Organization', '@id': `${origin}/#organization`, name: 'Business Lending Advocate', url: origin };
  const crumbs = [['Home', '/'], ['Articles', '/blog'], [title, `/blog/${slug}`]];
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BlogPosting', headline: title, description, mainEntityOfPage: url, url,
        author: org, publisher: org, datePublished: date, articleSection: topic,
        image: `${origin}${image}`, inLanguage: 'en-US', citation: sources.map(source => source[1]),
      },
      { '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, path], i) => ({
        '@type': 'ListItem', position: i + 1, name, item: `${origin}${path}`,
      })) },
    ],
  };
  const max = Math.max(...chart.rows.map(row => Math.abs(row[1])));
  const series = readingPaths.find(path => path.slugs.includes(slug));
  const related = articles.filter(item => post.related.includes(item.slug));
  const backlinks = articles.filter(item => item.related.includes(slug) && !post.related.includes(item.slug) && !series?.slugs.includes(item.slug));
  related.push(...backlinks.slice(0, Math.max(0, 5 - related.length)));
  return (
    <article className="bg-[#fafaf7] pb-20 text-[#0b2633]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
      <header className="home-dossier-bg relative bg-[#071824] text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-7 px-5 py-8 sm:py-12 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap gap-2 text-sm text-cyan-100">
              <Link href="/" className="underline">Home</Link> / <Link href="/blog" className="underline">Articles</Link> / {topic}
            </nav>
            <h1 className="font-serif text-[2.15rem] leading-[1.09] tracking-tight sm:text-5xl">{title}</h1>
            <p className="mt-5 text-lg leading-7 text-slate-200">{description}</p>
            <p className="mt-6 text-sm leading-6 text-amber-200">By Business Lending Advocate<br />
              <time dateTime={date}>{new Date(date).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })}</time> &middot; {summary(post).minutes} min read
            </p>
          </div>
          <Image src={image} alt={alt} priority width={1200} height={630} sizes="(min-width: 1024px) 500px, 100vw" className="w-full rounded-2xl" />
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl items-start gap-7 px-5 pt-7 sm:pt-12 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-16">
        <nav aria-label="On this page" className="border-l-2 border-amber-400 pl-4 lg:sticky lg:top-24">
          <p className="pb-2 text-xs font-bold uppercase tracking-[.16em]">On this page</p>
          {(post.worksheet || chart.operation) && <a className="block py-2 text-sm font-bold text-cyan-900 underline" href="#worksheet">{post.worksheet ? 'Try the calculator' : 'Try your own numbers'}</a>}
          {post.sbaQuestion && <a className="block py-2 text-sm font-bold text-cyan-900 underline" href="#contact">Discuss SBA 7(a) financing</a>}
          {sections.map(([heading], i) => <a className="block py-2 text-sm font-medium text-cyan-900 hover:underline" key={heading} href={`#part-${i + 1}`}>{heading}</a>)}
          <a href="#sources" className="block py-2 text-sm font-medium text-cyan-900 hover:underline">Sources &amp; further reading</a>
        </nav>
        <div className="min-w-0 max-w-[70ch]">
          <p className="border-b border-slate-300 pb-6 font-serif text-2xl leading-snug">{post.answer}</p>
          {sections.map(([heading, ...paragraphs], i) => (
            <section key={heading} id={`part-${i + 1}`} className="mt-9 scroll-mt-24">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{heading}</h2>
              {paragraphs.map(text => <p key={text} className="mt-4 text-[1.08rem] leading-[1.8] text-slate-800">{text}</p>)}
              {i === 2 && post.letter && (
                <blockquote className="mt-6 space-y-4 rounded-lg border border-slate-200 border-t-4 border-t-cyan-800 bg-white p-5 font-serif text-lg leading-8 shadow-sm sm:p-8">
                  {post.letter.map(line => <p key={line} className="first:font-bold">{line}</p>)}
                </blockquote>
              )}
              {i === 1 && (
                <figure className="mt-7 rounded-2xl border border-cyan-900/10 bg-[#e8f3f0] p-5 sm:p-7">
                  <figcaption className="text-lg font-bold">{chart.title}</figcaption>
                  {chart.rows.map(([label, value]) => (
                    <div key={label} className="mt-5">
                      <div className="mb-2 flex flex-wrap justify-between gap-1 text-sm font-semibold">
                        <span>{label}</span><span className="tabular-nums">{chart.ratio ? `${value.toFixed(2)}x` : chart.unit ? `${value.toLocaleString('en-US')} ${chart.unit}` : value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}</span>
                      </div>
                      <div aria-hidden className="h-3 overflow-hidden rounded-sm bg-cyan-950/10"><div className={`h-full ${value < 0 ? 'bg-red-700' : 'bg-cyan-800'}`} style={{ width: `${100 * Math.abs(value) / max}%` }} /></div>
                    </div>
                  ))}
                  <p className="mt-5 text-sm leading-6">{chart.note}</p>
                </figure>
              )}
              {i === 1 && post.worksheet && <Worksheet key={post.worksheet} id={post.worksheet} />}
              {i === 1 && chart.operation && <CaseMath key={slug} rows={chart.rows} operation={chart.operation} slug={slug} />}
              {i === 2 && post.banker && (
                <aside className="mt-7 border-l-4 border-amber-400 bg-amber-50 p-5 sm:p-6">
                  <h3 className="text-sm font-bold uppercase tracking-wider">A banker’s perspective</h3>
                  <p className="mt-3 font-serif text-xl leading-8">{post.banker}</p>
                  <p className="mt-3 text-xs text-slate-600">Illustrative credit review, not a quote or lender policy.</p>
                </aside>
              )}
            </section>
          ))}
          <aside id="contact" className="my-10 scroll-mt-24 rounded-2xl bg-[#092534] p-6 text-white sm:p-8">
            <h2 className="font-serif text-3xl">{action[0]}</h2>
            <p className="my-4 leading-7 text-slate-200">{action[1]}</p>
            <div className="flex flex-wrap items-center gap-3">
              {post.sbaQuestion && <SbaInquiry key={slug} slug={slug} question={post.sbaQuestion} />}
              <Link data-article-cta={slug} href={action[3]} className={`inline-flex min-h-12 items-center gap-2 rounded-lg py-3 font-bold ${post.sbaQuestion ? 'text-cyan-100 underline underline-offset-4' : 'bg-amber-300 px-4 text-slate-950 hover:bg-amber-200'}`}>{action[2]} <ArrowRight size={18} /></Link>
            </div>
            {post.sbaQuestion && <p className="mt-4 text-sm leading-6 text-slate-300">This sends an inquiry to Business Lending Advocate, an independent preparation service. It is not a loan application or a request to the SBA.</p>}
          </aside>
          <section id="sources" className="scroll-mt-24">
            <h2 className="text-xl font-bold">Sources &amp; further reading</h2>
            <ul className="my-4 space-y-3 text-cyan-900 underline underline-offset-4">
              {sources.map(([name, href]) => <li key={href}><a href={href} target="_blank" rel="noopener noreferrer">{name} <ArrowUpRight className="inline" size={16} /></a></li>)}
              <li><Link href={guide[1]}>{guide[0]}</Link></li>
            </ul>
            <p className="text-sm leading-6 text-slate-600">Businesses and figures are fictional U.S. examples, not lender quotes or approval criteria. Business Lending Advocate offers preparation services, not loans. Confirm requirements with your lender and consult a qualified professional for individual advice.</p>
          </section>
          {series && (
            <nav aria-label="Reading path" className="mt-9 rounded-2xl bg-[#e8f3f0] p-5 sm:p-7">
              <p className="text-xs font-bold uppercase tracking-widest text-cyan-800">Reading path</p>
              <h2 className="mt-2 font-serif text-2xl">{series.title}</h2>
              <ol className="mt-4 space-y-3">
                {articles.filter(item => series.slugs.includes(item.slug)).map((item, index) => (
                  <li key={item.slug} className="flex items-baseline gap-3">
                    <span className="text-sm font-bold tabular-nums text-cyan-800">0{index + 1}</span>
                    {slug === item.slug ? <span aria-current="page" className="font-bold">{item.title}</span>
                      : <Link className="text-cyan-900 underline underline-offset-4" href={`/blog/${item.slug}`}>{item.title}</Link>}
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <h2 className="mb-3 mt-9 border-t border-slate-300 pt-7 font-serif text-3xl">Keep reading</h2>
          {related.map(item => <Link className="flex items-center justify-between gap-4 border-b border-slate-200 py-4 font-semibold text-cyan-900 hover:underline" key={item.slug} href={`/blog/${item.slug}`}>{item.title}<ArrowRight className="shrink-0" size={18} /></Link>)}
        </div>
      </div>
    </article>
  );
}
