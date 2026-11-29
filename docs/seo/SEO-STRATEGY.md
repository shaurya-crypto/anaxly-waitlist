# Anaxly SEO Strategy (2026-11-29)

No edtech template ships with the SEO tool, so this plan blends the SaaS template (product, pricing, comparisons) and the Publisher template (study content).

> **No search volumes or difficulty scores were measured.** DataForSEO and Moz are not connected. Treat every keyword below as a hypothesis, and confirm it in Google Search Console and Keyword Planner before investing in it.

## 1. Discovery

| | |
|---|---|
| **Product** | AI tutor for CBSE Classes 9–12, Maths and Science. It teaches live, 1-on-1 and Socratically (by asking questions) on an interactive chalkboard. |
| **Revenue** | 60-day crash course (₹4,499–6,999 per class), monthly and yearly plans (₹699–1,899 a month), and a free tier. |
| **Audience** | **Students** (14–18) search for answers and explanations. **Parents** search for "best tutor", "crash course" and prices, and they are the ones who pay. |
| **Starting point** | New domain with no backlinks and no Common Crawl presence. The technical base is now solid: pre-rendered pages, metadata, structured data, sitemap and IndexNow. The weak points are content depth and trust (E-E-A-T). |
| **Timing** | CBSE board exams run roughly mid-February to March 2027. Demand for crash courses and revision peaks **December to February**. That window starts now and is the single biggest constraint on this plan. |

### Goals
1. Fill crash-course seats for the 2027 board season. This is a paid conversion goal for December to February.
2. Grow the waitlist through informational traffic.
3. Become a cited source in AI answers about CBSE Maths and Science.

## 2. Positioning against competitors

Details are in `COMPETITOR-ANALYSIS.md`. Incumbents (Vedantu, Physics Wallah, BYJU'S, LearnCBSE, Doubtnut, Khan Academy) own generic "NCERT solutions" searches through huge page counts and domain authority. Anaxly can't win that head-on in year one.

Where Anaxly can win:
1. **Exam-mark answers.** Explain how marks are awarded for each step against CBSE marking keys. Generic solution sites rarely do this.
2. **Chalkboard derivations.** Visual, step-by-step derivations ("derive v² = u² + 2as") that work as video and image content.
3. **Short-window intent.** Searches like "CBSE Class 10 crash course", "revise Class 12 Physics in 15 days" and "last-minute board prep plan".
4. **Price-conscious parents.** Searches like "affordable online tutor CBSE" and "1-on-1 tutor at low cost".

## 3. Content pillars

| Pillar | Purpose | Example URLs |
|---|---|---|
| **Board prep** (money pillar) | Converts to the crash course | `/crash-course`, `/crash-course/class-10`, `/cbse-board-exam-2027/revision-plan` |
| **Marking-scheme answers** | Earns links and AI citations | `/cbse/class-10/maths/real-numbers` |
| **Derivations library** | Wins image, video and AI citations | `/derivations/physics/equations-of-motion` |
| **Parent guides** | Builds trust and converts parents | `/parents/ai-tutor-vs-private-tutor`, `/parents/is-ai-tutoring-safe` |
| **Product and comparison** | Bottom-of-funnel visitors | `/pricing`, `/how-it-works`, `/compare/anaxly-vs-private-tutor` |

URL tree: `SITE-STRUCTURE.md`.

## 4. E-E-A-T plan

These are prerequisites, not extras. Any page giving study advice to minors and asking parents for money gets close scrutiny.
- **About page**: founders, teaching background, company name and address. *Blocked on details from you.*
- **Subject reviewers**: name a qualified teacher who reviews each chapter page. Show a byline, "Reviewed by …", the date and their credentials. Add `Person` structured data.
- **Refund and cancellation policy page** (Razorpay also expects one).
- **Proof**: pilot-student results, real chalkboard screenshots, and testimonials with consent.
- **One product description everywhere**: decide whether a human or an AI teaches, and use the same answer on every page.

## 5. Technical foundation

Most of this is done (PRs #12–#14):
- Pre-rendered HTML for every page
- A canonical tag on every page
- Structured data: Organization, WebSite and Course
- Sitemap and IndexNow
- Security headers

Remaining work:
- **New page types** need build-time rendering as they are added. The `ROUTES` list in `src/seo/routes.ts` already drives this, so chapter pages can be generated from data files.
- **Structured data for new pages**:
  - `Article` and `Person` on guides
  - `Course` on each class page
  - `VideoObject` on derivations
  - `BreadcrumbList` across the site
  - `QAPage` only for genuine question-and-answer pages
  - Not `FAQPage`, which no longer gets a Google rich result
- **Core Web Vitals targets**: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 on mobile 4G. Measure with Lighthouse first.
- **Search Console and Bing Webmaster Tools**: verify both, submit the sitemap, and review weekly.

## 6. AI search readiness
- Open every page with an "X is …" definition, then a short self-contained answer block (about 130–170 words; this is a rule of thumb, not a Google requirement).
- Use question-style headings, matching how students actually phrase questions.
- Build entity signals: YouTube channel (derivations), Instagram and Reels, a LinkedIn company page, and `sameAs` links in the Organization structured data.
- Earn genuine Reddit and Quora presence by answering real questions. No spam.

## 7. KPI targets

There is no baseline data yet (Search Console has just been set up), so targets are directional.

| Metric | Baseline (Nov 2026) | 3 months (Feb 2027) | 6 months (May 2027) | 12 months (Nov 2027) |
|---|---|---|---|---|
| Indexed pages (Search Console) | ~6 | 40 | 150 | 300+ |
| Organic clicks per month | ~0 | 1,000 | 5,000 | 20,000 |
| Search terms in top 10 | 0 | 15 (brand + crash course) | 80 | 300 |
| Referring domains | ~0 | 15 | 40 | 100 |
| Crash-course enrolments from organic search | 0 | track | track | track |
| Core Web Vitals (mobile) | not measured | all "Good" | all "Good" | all "Good" |
| AI citations (manual check of 20 prompts) | 0 | 2 | 6 | 12 |

Check these in Search Console (Performance and Pages), GA4 or Clarity conversions, and a monthly manual check of the same 20 prompts in ChatGPT, Perplexity and Google AI Mode.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Thin or near-duplicate chapter pages at scale | Hard quality gate (`IMPLEMENTATION-ROADMAP.md`): a named reviewer and original worked answers on every page. Publish in batches and watch indexing rates. |
| Missing the board-season window | Weeks 1–4 go to crash-course pages and revision plans. Pillar content comes after. |
| Trust gaps on a paid product for minors | Ship the About, refund and reviewer pages before scaling content. |
| Incumbents outrank on head terms | Target long-tail searches about marks and derivations first, plus brand and crash-course searches. |
| AI-generated content flagged as low quality | Every page needs original worked examples, teacher review and a byline. No bulk AI text. |
