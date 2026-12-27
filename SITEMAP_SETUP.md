# Search visibility and article publishing

## Audit: December 27, 2026

Baseline from public HTTP responses at `https://www.businesslendingadvocate.com`.
These are technical observations, not traffic, rankings or indexing estimates.

| Area | Before | Change |
| --- | --- | --- |
| Discovery | Production sitemap listed 34 URLs, including an access-controlled workspace, but omitted the one article. All entries shared the same March date. | List 133 public URLs, including 100 posts; omit the gated workspace and unsupported modification dates. |
| Rendering | Initial HTML for the home page, blog and key marketing pages lacked their main heading. A shared search-parameter reader triggered client rendering. | Keep public content outside client-only loading boundaries. Test with JavaScript disabled, not just a text search on the response. |
| Canonicals | Old article pointed to a redirecting non-www host and repeated the brand in the title. Legal pages lacked canonicals. | Use the www origin and a single title template. New articles have individual descriptions, social cards and structured data. |
| Information architecture | A featured post and resource links, with no article search. | Searchable grid or text index, topic and interactive filters, 15 reading paths and contextual next steps. |
| Measurement | A GA4 configuration was present, but the browser blocked `analytics.google.com/g/collect` under the existing Content Security Policy. Page views could precede initialization and timers could survive navigation. | Permit Analytics collection hosts, initialize the event queue before hydration, clean up route timers and scroll listeners, and tag article CTAs. |

## Source of truth

- `app/sitemap.ts` and `app/robots.ts` are the active Next.js metadata routes. Do not add copies to `public/` or run a postbuild generator. `docs/seo-baseline/` preserves the obsolete setup for comparison only; its static files were not the live HTTP responses.
- `lib/articles.ts` supplies the collection, search summaries, static routes, related articles and sitemap. Use permanent descriptive slugs. Keep publication dates accurate; update the sitemap modification date only after substantive edits. The original post retains its standalone route.
- `lib/fieldbook/` adds 59 case studies in 12 reading paths. Each study links to an existing article and a relevant product. Choose `operation` only for a three-row dollar chart where the third number equals the first two added or subtracted; `CaseMath` lets readers test that step. Use a dedicated worksheet for multi-step formulas. Do not count a simple case calculation as a standalone loan calculator.
- `lib/borrower-articles.ts` groups worked examples into reading paths, not additional index pages. Keep a single primary page for each decision. SBA Express covers repeat draws, WCP covers pre-invoice funding, occupancy covers floor area, and prepayment covers early principal. Schedule C, shareholder distributions and trailing statements answer different reporting questions. Aging, concentration and cash cycle measure overdue balances, single-buyer exposure and time tied up, respectively.
- Before adding a page, compare the question and worked calculation with existing posts and loan guides. Expand the existing page for synonyms or minor variations. After launch, review Search Console queries by page: investigate overlapping URLs for the same task before merging or redirecting anything.
- `lib/industry-articles.ts` pairs each industry case with a calculator in `lib/industry-worksheets.ts`. Test the default, downside and invalid-input cases when changing a formula. The first edit emits `calculator_interaction` with `interaction_name=worksheet_edited` and industry in `placement`, without the reader's numbers.
- `lib/lending-articles.ts` contains SBA comparisons and illustrative credit reviews. Verify fees against the notice for the approval date (review FY 2027 examples by September 30, 2027) and equity rules against current SOP 50 10 and later notices. `sbaQuestion` enables a prefilled but editable form, tracked by `cta_click` with `cta_id=sba_7a_inquiry`. A click is not a submitted lead. Check `generate_lead` separately.
- Add an original, legible 1200 x 630 PNG in `public/images/articles/`. Check the calculation against the body, the chart labels and the image description. Use identifiable sources, flag hypothetical figures, and have a qualified reviewer check financial explanations and changing SBA requirements. Do not claim approval odds or reviewer credentials.
- Test with `npm run build`, then run `npm run start -- --port 3187` and `PLAYWRIGHT_BASE_URL=http://localhost:3187 npm run test:e2e -- e2e/articles.spec.ts` in a second shell. Stop the server before another build. Inspect `/sitemap.xml`, `/robots.txt`, a social image and one unknown slug (404).

## Launch checks

1. After deployment, fetch the public sitemap and submit `https://www.businesslendingadvocate.com/sitemap.xml` in the verified Search Console property. Inspect the hub and representative articles using URL Inspection and Google's Rich Results Test. Check the selected canonical, visible text and structured data. Submission does not guarantee indexing.
2. Verify `NEXT_PUBLIC_GA_MEASUREMENT_ID` at build time. In GA4 DebugView, open an article directly, navigate to a related article and click its tool link. Expect one `page_view` per URL and a `cta_click` with `page_template=blog_article`, `section_id` (slug on new posts) and `destination_url`. Use page path for reporting. Check GTM triggers and GA4 enhanced history/scroll measurement for duplicates before using counts. Search text stays in the browser.
3. Review consent settings before paid campaigns. The existing Google tag defaults to granted storage; confirm the consent flow with the site's privacy owner for the jurisdictions served.
4. Record a pre-launch 28-day export from Search Console and GA4. Compare equal periods by landing page, device and branded vs. non-branded queries. Check submitted vs. indexed pages, impressions, clicks, CTR and mobile Core Web Vitals. In GA4 compare organic landing sessions, sessions with an article CTA click, calculator results and leads. Use sessions, not raw clicks, for conversion rates.
5. Investigate high-impression, low-CTR queries against the actual page title and search intent. Review articles that attract traffic but few tool starts for mismatched next steps. Recheck links and lending guidance quarterly and whenever programs change.
