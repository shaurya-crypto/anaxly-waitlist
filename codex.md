# Anaxly Waitlist — Claude Handoff

## Repository context

- Workspace root: `C:\Users\gopin\Downloads\Projects\Anaxly\anaxly-waitlist`
- Application root: `Anaxly-waitlist-main`
- Current branch: `perf/intro-video-mobile`
- Application changes through: `7d15732 fix(boot): skip intro video on mobile`
- Remote branch is aligned with `origin/perf/intro-video-mobile`.
- Session changes were split into separate commits and pushed individually with explicit user approval. This handoff is committed separately.

## Product

Anaxly is an education website for Indian Classes 9–12 students. The site includes landing pages, CBSE board-exam content, live demo classroom, crash-course plans, waitlist signup, referrals, Razorpay checkout, OTP verification, and legal/career pages.

## Runtime flow

1. `src/main.tsx` starts React hydration for prerendered routes or mounts React for other routes.
2. `src/App.tsx` owns routing, Lenis smooth scrolling, GSAP `ScrollTrigger`, referral capture, route metadata, page reveal, shared navigation, and footer.
3. `index.html` owns the first-load loader and intro splash before the app bundle is ready.
4. React pages use lazy loading for most secondary routes.
5. Browser code calls Supabase Edge Functions through `src/lib/supabase.ts`.
6. Supabase migrations and Edge Functions implement waitlist, OTP, referrals, discounts, payments, token wallets, and Razorpay webhook processing.
7. `scripts/prerender.mjs` produces static HTML for the SEO route set during `npm run build`.

## Important invariants

- Browser code may contain only the Supabase URL and anon key. Never expose service-role, Brevo, function-secret, or Razorpay secret values in frontend code.
- Checkout amounts, discounts, referral use, payment verification, and token entitlements must be recomputed and authorized in Edge Functions, not trusted from the browser.
- Paid plans are manually renewed. There is no automatic recurring charge.
- Plan tokens expire with their monthly allowance period; purchased token packs do not expire.
- `?ref=` must persist through navigation and prefill the join flow.
- Respect reduced-motion preferences and preserve the intro fallback for slow, constrained, or failed media loads.
- Keep prerendered route behavior compatible with client-side routing and deep links.
- Preserve unrelated dirty work and verify the exact nested checkout before editing.

## Current intro-splash implementation

- `index.html` chooses `/intro-480.mp4` for small screens or slow/Save-Data connections, otherwise `/intro-720.mp4`.
- Viewports up to 760px skip the intro video and use the wordmark loader. Reduced-motion users also skip the video.
- It uses `/intro-poster.jpg`, waits for playable/buffered media, has a 12-second fallback, a skip button, and a seven-second playback cap.
- `sessionStorage` key `anaxly-intro-seen` prevents replay in the same session.
- `src/main.tsx` only runs the short wordmark loader when the intro is not active.
- Latest commit replaced the larger `/public/intro.mp4` with two smaller encodes and moved boot logic inline so it does not wait for the app bundle.

## Useful commands

Run from `Anaxly-waitlist-main`:

```powershell
npm install
npm run dev
npm run build
npm run lint
```

`npm run build` runs TypeScript, Vite client build, SSR build, and prerendering. Inspect `dist/` and `dist-ssr/` after production-build changes.

## Key paths

- `src/App.tsx` — route and global runtime orchestration
- `src/main.tsx` — hydration/mount and boot loader
- `index.html` — inline intro splash and initial loader
- `src/pages/` — public pages
- `src/classroom/` — live classroom and visualization system
- `src/lib/supabase.ts` — browser-to-Edge-Function API boundary
- `src/lib/plans.ts` — plan and pricing definitions
- `supabase/functions/` — server-side email, checkout, demo, and webhook logic
- `supabase/migrations/` — database schema and security changes
- `WAITLIST_SETUP.md` — deployment secrets, Brevo, Razorpay, and migration setup
- `docs/seo/` — SEO strategy and implementation notes
- `tests/waitlist.test.ts` — waitlist-related tests

## Handoff rules for Claude

Before changing code, inspect current `git status`, branch, recent commits, and the relevant runtime path. Trace behavior and invariants first. Make the smallest complete change at the owning layer. Run the smallest sufficient proof, preferably `npm run build` for frontend/runtime changes. Report changed files, verification, and unresolved risks. Do not send external messages, deploy, alter production secrets, or make public repository changes without explicit approval.

## Recent verification

The final application changes passed `npm run build` (TypeScript, client build, SSR build, and prerendering). Existing Vite configuration-loader and bundle-size warnings remain. `git diff --check` passed. Browser/mobile visual review, live AI/microphone behavior, payment flow, and Edge Function runtime tests remain unverified.

## Session changes and pushed commits

- `7f9ac6a` — Landing and course presentation: interactive-class wording, class-specific subjects, free first day on 16 December, compact benefit panels, dark closing section, highlighted course button, viewport-controlled explainer playback, and footer wordmark clipping fix.
- `417d4d4` — Class 11–12 Science/Commerce selection, server validation, order metadata for both paid and fully discounted orders, OTP-protected seat lookup, duplicate reservation feedback, navigation menu, and Done action.
- `160ec1d` — Demo lobby lesson preview and feature explanations, clearer setup, accessible selection state, mobile classroom controls, and simplified lazy-loading fallback.
- `7d15732` — Mobile intro video fallback.

Science subjects: Physics, Chemistry, Maths, Biology. Commerce subjects: Economics, Business Studies, Accountancy. Classes 9–10: Maths and Science.

## Deployment and integration notes

- Pushes target `origin/perf/intro-video-mobile`, not `main`. No merge or manual production deployment was performed.
- Latest inspected `origin/main` was `91bf911`; it has separate classroom, prompt, audio and demo cooldown work absent from this branch. Integrate deliberately, preserving both sets of changes.
- The Supabase deployment workflow runs on `main` pushes affecting Supabase, or manual dispatch. Pushing this feature branch does not activate the backend changes.
- Deploy `waitlist-checkout` with the matching frontend before relying on stream persistence, seat lookup, or duplicate reservation feedback. Existing frontend clients without a stream cannot purchase Class 11–12 once the stricter backend is deployed.
- The local frontend uses the configured Supabase backend; local UI changes do not prove backend deployment.
- Reservation status is available only after OTP email verification. Keep this privacy boundary.
- Tester report: `C:\Users\gopin\Downloads\#Glitch 01-.pdf`. Code changes address its eight items; interactive acceptance testing remains outstanding.

## Parent score notifications: checked, not implemented

This repository advertises parent dashboards and weekly WhatsApp score reports and contains a `parent_reports` entitlement. No parent-contact storage, score-report delivery worker, WhatsApp integration, or reporting schedule was found in this branch or the inspected `origin/main` backend. Do not describe parent score notifications as operational. A separate design attributed to Gopinath was not available for verification here.

## User authorization

The user first required local-only work, then explicitly authorized separate commits and one-by-one GitHub pushes for these changes. Future changes or production deployments require their own task authorization. Every Codex-authored commit must have a Conventional Commit subject, a specific explanatory body, and `Co-authored-by: Jarvis <technicalmanjash@gmail.com>`. Never add Claude attribution to Codex work.
