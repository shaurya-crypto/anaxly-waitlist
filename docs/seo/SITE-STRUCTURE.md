# Site Structure

```
/                                   Home (definition, how it works, proof, CTA)
├── /how-it-works                   Chalkboard + Socratic method, sample lesson
├── /crash-course                   Hub (exists)
│   ├── /crash-course/class-9       Per-class Course page + Offer schema
│   ├── /crash-course/class-10
│   ├── /crash-course/class-11
│   └── /crash-course/class-12
├── /pricing                        (exists)
├── /cbse-board-exam-2027
│   ├── /revision-plan              15/30/45-day plans by class
│   ├── /date-sheet                 Update when CBSE publishes it
│   └── /marking-scheme             Explainer + links to chapter answers
├── /cbse/{class}/{subject}         Subject hub, e.g. /cbse/class-10/maths
│   └── /{chapter}                  Concept, worked questions with marks per step, PYQs
├── /derivations/{subject}/{slug}   Chalkboard derivation: video, steps, VideoObject
├── /parents
│   ├── /ai-tutor-vs-private-tutor
│   ├── /is-ai-tutoring-safe
│   └── /how-to-help-your-child-prepare-for-boards
├── /compare/anaxly-vs-private-tutor
├── /about                          Founders, company, reviewers (blocked on details)
├── /reviewers/{name}               Person schema
├── /refund-policy                  (blocked on terms)
├── /careers /privacy /terms        (exist)
└── /reserve /join                  noindex (exist)
```

## Page counts and quality gates
- **Chapter pages:** about 4 classes × 2–4 subjects × 10–15 chapters, roughly 150–200 pages. These are not location pages, but the same rule applies: each page needs **at least 60% unique content**, a named reviewer and original worked questions. Publish them in batches of about 20 and check the "Crawled – currently not indexed" rate before publishing the next batch.
- **Derivations:** about 30–50 high-value ones across Classes 9–12 Physics and Maths.

## Internal linking
- Each chapter page links to its subject hub, to related derivations and to the crash course for that class.
- Each subject hub links to all its chapters and to the revision plan.
- The homepage links to the crash-course hub, how-it-works, pricing and the board-exam hub.
- Add breadcrumbs, with `BreadcrumbList` structured data, on every page below the top level.
