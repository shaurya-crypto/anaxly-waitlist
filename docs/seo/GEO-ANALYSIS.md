# GEO Analysis: www.anaxly.in (2026-11-29)

Scope: `/` and `/crash-course`. Evidence: curl of live site + source review. Live site = `main` (PR #12 not yet deployed). No DataForSEO / SE Ranking, so platform visibility was **not measured**.

## 1. GEO Readiness Score

| Category | Weight | Live (main) | After PR #12 |
|---|---|---|---|
| Citability | 25% | 30 | 45 |
| Structural readability | 20% | 45 | 50 |
| Multi-modal | 15% | 30 | 30 |
| Authority & brand | 20% | 10 | 15 |
| Technical accessibility | 20% | 5 | 70 |
| **Total** | | **24/100** | **43/100** |

Heuristic checklist score, not a predicted citation rate.

## 2. Platform readiness (qualitative, not measured)

- **Google AI Overviews / AI Mode**: served from the Googlebot index. Googlebot renders JS, so content is reachable, but every URL shares one title and description and has no schema. Weak. PR #12 fixes metadata and schema.
- **ChatGPT Search / Perplexity / Claude search**: their crawlers fetch raw HTML. Live site gives them an empty `<div id="root">`. Effectively invisible until PR #12 ships.
- **Bing Copilot**: no sitemap, limited JS rendering. PR #12 adds sitemap; IndexNow not set up.

## 3. AI crawler access

Live `/robots.txt` returns the SPA HTML (200, text/html), so no rules apply and all bots are allowed by default. PR #12 ships `User-agent: * / Allow: /`.

Search citability:
- `Googlebot` (Google Search, AI Overviews, AI Mode): allowed
- `OAI-SearchBot` (ChatGPT Search): allowed
- `Claude-SearchBot` (Claude search): allowed
- `PerplexityBot` (Perplexity search): allowed
- `Applebot` (Siri/Spotlight/Safari): allowed

Training only (licensing choice, no search effect):
- `GPTBot` (OpenAI training): allowed
- `ClaudeBot` (Anthropic training): allowed
- `Google-Extended` (Gemini/Vertex training and grounding; not Search inclusion): allowed
- `CCBot` (Common Crawl): allowed
- `Applebot-Extended` (Apple Intelligence training): allowed

No change needed for visibility. Block training bots only if you object to training use.

## 4. llms.txt

Live: missing (returns HTML). PR #12 generates `/llms.txt` from the route list. Google says it does not help or hurt Search; it carries **no weight** in this score. Kept only as a cheap map for non-Google systems.

## 5. Brand mentions

Not checked with tooling. Observed: footer X/LinkedIn links point to bare `twitter.com` / `linkedin.com`, no `sameAs`, no About page, no founders named. A new brand likely has no Wikipedia, Reddit or YouTube presence. This is the biggest long-term gap: brand mentions correlate more strongly with AI visibility than backlinks (Ahrefs, 75k brands, 2025-12-12; correlation, not causation).

## 6. Passage-level citability

Good, quotable (crash course, JS-rendered):
- "The whole syllabus in 45 days. Then 15 days of revision."
- Fees per class: ₹4,499 / ₹4,999 / ₹5,999 / ₹6,999
- Weekly, monthly and final board-pattern mock tests; answers checked against CBSE marking keys

Missing:
- No "Anaxly is …" definition in the first 60 words of either page. The homepage hero says "A personal tutor that thinks with you" without saying AI or CBSE.
- No self-contained answer block (~130–170 words, heuristic) about what the crash course is, who it is for and how it works.
- Headings are slogans ("Two phases, 60 days", "Socratic, not a lecture"), not questions.
- No dates or academic year.

## 7. Server-side rendering

Live: client-only. Raw HTML for every route is the same 1,254-byte shell. PR #12 emits per-route HTML with head metadata, JSON-LD and a short text summary, so non-JS crawlers get the key facts. Not full SSR: the rest of each page is still JS-only.

## 8. Top 5 changes

1. **Merge and deploy PR #12.** Unblocks every non-Google AI crawler. *Fails if* `curl https://www.anaxly.in/crash-course | grep CBSE` finds nothing. *Watch:* Search Console "Indexed" count.
2. **Add an answer-first intro on both pages** (see section 10), and put it in the prerendered summary too. Depends on 1. *Fails if* the raw HTML lacks the "Anaxly is…" sentence.
3. **Build entity signals.** Real X/LinkedIn/YouTube profiles, `sameAs` in Organization schema, an About page naming founders and the company. *Watch:* branded search for "Anaxly" shows your own profiles.
4. **Crash-course FAQ with question headings.** Subjects covered, start dates, refunds, devices, human or AI teacher. Plain HTML, not FAQPage schema (no SERP benefit since May 2026). *Watch:* AI answers to "Anaxly crash course price" quote your page.
5. **Fix the product description conflict.** Pricing says "face-to-face live video tutoring", crash course says "AI tutoring". AI systems will repeat the contradiction. Pick one.

## 9. Schema

In PR #12: Organization + WebSite on every page, Course + 4 INR Offers on `/crash-course`. Next:
- `sameAs` on Organization once real profiles exist
- `VideoObject` for the landing demo (needs `uploadDate`, `thumbnailUrl`, a description)
- `Person` for founders on the About page
- `courseSchedule` / start dates on CourseInstance once batches are fixed

## 10. Rewrite suggestions

**Homepage, first paragraph (replace lede):**
> Anaxly is a personal AI tutor for CBSE students in Classes 9–12. It teaches Maths and Science one-on-one in live voice lessons on an interactive chalkboard, asking questions instead of lecturing, at a fraction of the cost of a private tutor.

**Crash course, under the H1:**
> The Anaxly CBSE Crash Course is a 60-day programme for Classes 9–12: the full syllabus in 45 days of live 1-on-1 AI tutoring, then 15 days of revision with board-pattern mock tests. Fees are ₹4,499 (Class 9), ₹4,999 (Class 10), ₹5,999 (Class 11) and ₹6,999 (Class 12), with every feature included.

**Heading rewrites:**
- "Two phases, 60 days" → "How does the 60-day CBSE crash course work?"
- "Mock tests and answer checking" → "How are mock tests checked?"
- "How to enrol" → "How do I enrol in the crash course?"
