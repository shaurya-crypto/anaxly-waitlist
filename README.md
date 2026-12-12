# Anaxly

Anaxly's CBSE course website, waitlist, checkout, and interactive AI classroom demo for Classes 9–12.

## Local development

The application lives in `Anaxly-waitlist-main`, not the repository root.

```sh
cd Anaxly-waitlist-main
npm ci
npm run dev -- --host 127.0.0.1
```

Open the local URL printed by Vite, normally `http://127.0.0.1:5173`.

Use a Node.js version compatible with the installed Vite package. Dependencies and scripts are defined in [package.json](Anaxly-waitlist-main/package.json).

## Commands

Run these from the application directory:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Check TypeScript, build client and server bundles, then prerender public pages |
| `npm run preview` | Preview the generated production site locally |
| `npm run lint` | Run Oxlint |

Build output is written to `dist/` and `dist-ssr/` inside the application directory. A successful frontend build does not verify live payments, email delivery, or AI provider access.

## Features

- Public course pages, pricing, CBSE exam resources, and legal pages.
- Classes 9–10: Maths and Science.
- Classes 11–12: Science or Commerce selection at checkout.
- Science subjects: Physics, Chemistry, Maths, and Biology.
- Commerce subjects: Economics, Business Studies, and Accountancy.
- Email OTP verification, referral codes, reservation lookup, and Razorpay checkout.
- Live AI demo with a chalkboard, spoken or typed questions, and contextual visual tools.
- Prerendered pages, route metadata, and generated sitemap resources.

Parent dashboards and WhatsApp progress reports appear in product descriptions, but this repository does not implement parent score notification delivery.

## Repository structure

```text
Anaxly-waitlist-main/
  src/
    main.tsx           Client mounting and hydration
    App.tsx            Routes and shared page layout
    pages/             Public pages and enrollment
    components/        Shared website components
    classroom/         Live demo, audio, and whiteboard tools
    lib/               Browser APIs, plans, and referral helpers
    seo/               Route metadata and public content
  public/              Static media, icons, and intro assets
  scripts/             Prerendering and indexing utilities
  supabase/
    functions/         OTP, checkout, email, webhook, and demo endpoints
    migrations/        Database schema and access controls
  vite/                SEO generation and local demo support
docs/seo/              SEO planning documents
.github/workflows/     CI, indexing, and Supabase deployment
```

The `@` import alias resolves to `src/classroom`.

## Configuration

Frontend configuration supports `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_SITE_URL`. The Supabase client includes fallback project configuration; local frontend requests can therefore reach the configured remote backend.

Local demo support reads the server-side `GEMINI_API_KEY`. Production demo sessions also require provider configuration in Supabase Edge Function secrets. Keep provider keys, Supabase service-role keys, payment secrets, and email credentials out of browser bundles and Git.

See [Waitlist setup](Anaxly-waitlist-main/WAITLIST_SETUP.md) for OTP, Brevo, Razorpay, database migrations, and backend secrets. Check the migration directory for the complete current list of migrations.

## Deployment

The frontend uses Vite client and SSR builds plus static prerendering. Hosting configuration is in [vercel.json](Anaxly-waitlist-main/vercel.json).

The Supabase workflow deploys on matching changes pushed to `main`, or through manual dispatch. Feature-branch pushes do not trigger that workflow. Deploy matching frontend and backend versions together when changing API contracts, including stream validation and reservation lookup.

Payment amounts and entitlement checks belong on the server. Reservation lookup requires an OTP-verified email. Never remove these checks to simplify a UI flow.
