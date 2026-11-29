# Implementation Roadmap

Each item lists:
- **Depends on:** what must be done first
- **Failed if:** how we'd know it didn't work
- **Watch:** a leading indicator to track

## Phase 1: Foundation (weeks 1–4, Dec 2026)
1. **Merge PR #14** (pre-rendering), then re-run the drift baseline.
   - Failed if: the render check shows more than 50% of words appearing only after JavaScript.
2. **Trust pages**: About, refund policy, how-it-works, and one consistent answer on whether a human or an AI teaches.
   - Depends on: details from you.
   - Watch: crash-course conversion rate in Clarity.
3. **Per-class crash-course pages** (`/crash-course/class-9`–`/crash-course/class-12`), each with its own `Course` structured data and FAQ section.
   - Watch: Search Console impressions for "class X crash course".
4. **Search Console and Bing Webmaster Tools**: verify both, submit the sitemap and confirm IndexNow is working.
5. **Measure Core Web Vitals** with Lighthouse or PageSpeed and fix anything that isn't "Good".
6. **Switch the security policy (CSP) from report-only to enforced** once the console is clean.
7. **Create social profiles** (YouTube, Instagram, LinkedIn, X) and add their URLs as `sameAs` in the Organization structured data.

## Phase 2: Expansion (weeks 5–12, Jan–Feb 2027)
1. **Board-exam hub**: revision plans, marking-scheme explainer, date sheet.
   - Watch: clicks on revision-plan pages.
2. **Chapter page template, built from data**: add `ROUTES` entries per chapter, generated from JSON, and pre-render them.
   - Quality gate: a named reviewer, at least 3 original worked questions with marks per step, at least 600 words, at least 60% unique content.
   - Failed if: more than 30% of batch 1 is "Crawled – currently not indexed" after 4 weeks.
3. **First 10 chapter pages and 5 derivations**, each with its video.
4. **Breadcrumbs with `BreadcrumbList` structured data**, plus hub-and-spoke internal links.
5. **Launch outreach**: Product Hunt, Startup India, YourStory/Inc42 pitch, school partnerships.
   - Watch: referring domains (target 15).

## Phase 3: Scale (months 4–6, Mar–May 2027)
1. **Chapter pages in batches of about 20.** Publish the next batch only if the previous one is more than 70% indexed.
2. **Parent guides and comparison pages.**
3. **AI search work**: answer-first intros on every page, then the monthly check of 20 prompts.
4. **Performance**: shrink the main JavaScript bundle (gsap, lenis and Supabase are loaded on routes that don't need them).

## Phase 4: Authority (months 7–12, Jun–Nov 2027)
1. **Original research**, such as a student study-habits survey published as a report. It is the most likely asset to earn links and citations.
2. **Teacher reviewer network** and `Person` pages for each reviewer.
3. **YouTube consistency**: 2 derivation videos a week.
4. **2028 board season refresh** in September–November.
5. **Ongoing upkeep**: a `/seo drift compare` check after each deploy, plus a quarterly `/seo audit`.

## Resources
- **Teacher reviewers**: 1–2 part-time (Maths, Science).
- **Writer and editor**: 1, producing 2–3 pages a week.
- **Video**: chalkboard screen-recordings, so no studio is needed.
- **Developer time**: about 2–3 days for the data-driven chapter template, then minimal.
