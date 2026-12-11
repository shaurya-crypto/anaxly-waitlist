import type { Plugin } from 'vite'
import { BRAND_ALIASES, BRAND_MISSPELLINGS, SOCIAL_PROFILES, X_HANDLE } from '../src/seo/content'
import { NOT_FOUND, ROUTES, SITE, SITE_JSON_LD, canonicalFor, type RouteMeta } from '../src/seo/routes'

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const ldScript = (o: object) =>
  `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`

const OG_IMAGE = `${SITE}/demo-poster.jpg`

function render(template: string, r: RouteMeta): string {
  const url = canonicalFor(r)
  const head = [
    r.noindex ? '<meta name="robots" content="noindex, follow" />' : `<link rel="canonical" href="${url}" />`,
    ...(r.noindex ? [] : [
      `<link rel="alternate" hreflang="en-IN" href="${url}" />`,
      `<link rel="alternate" hreflang="x-default" href="${url}" />`,
    ]),
    '<meta name="geo.region" content="IN" />',
    '<meta name="geo.placename" content="India" />',
    '<meta name="language" content="English" />',
    `<meta name="keywords" content="Anaxly, ${[...BRAND_ALIASES, ...BRAND_MISSPELLINGS].join(', ')}, CBSE AI tutor, NCERT Maths Science tutor, CBSE Commerce tutor, Accountancy Business Studies Economics Class 11 12, Class 9 10 11 12 CBSE crash course, Bajrang Saran, Shaurya Prabhakar" />`,
    '<meta property="og:site_name" content="Anaxly" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="en_IN" />',
    `<meta property="og:title" content="${esc(r.title)}" />`,
    `<meta property="og:description" content="${esc(r.description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${OG_IMAGE}" />`,
    '<meta property="og:image:width" content="1280" />',
    '<meta property="og:image:height" content="720" />',
    '<meta property="og:image:alt" content="Anaxly AI tutor teaching on a live chalkboard" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:site" content="${X_HANDLE}" />`,
    `<meta name="twitter:title" content="${esc(r.title)}" />`,
    `<meta name="twitter:description" content="${esc(r.description)}" />`,
    `<meta name="twitter:image" content="${OG_IMAGE}" />`,
    ldScript(SITE_JSON_LD),
    ...(r.jsonLd ?? []).map(ldScript),
  ].join('\n    ')

  return template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(r.title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(r.description)}" />`)
    .replace('</head>', `    ${head}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root"><!--app--><!--/app--></div>`)
}

const fileFor = (path: string) => (path === '/' ? 'index.html' : `${path.slice(1)}.html`)

/**
 * Build-time SEO pages. Emits one HTML file per public route (own title, description,
 * canonical, Open Graph, JSON-LD), a noindex 404.html (scripts/prerender.mjs then fills #root with the rendered app),
 * plus robots.txt, sitemap.xml and llms.txt generated from the same route list.
 */
export default function seoPages(): Plugin {
  return {
    name: 'anaxly-seo-pages',
    apply: 'build',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const index = bundle['index.html']
      if (!index) return // SSR build: nothing to emit
      if (index.type !== 'asset') throw new Error('seo-pages: index.html is not an asset')
      // Preload the latin Inter subset so text paints in its final font without a late swap.
      const font = Object.keys(bundle).find((f) => /inter-latin-wght-normal-[^/]*\.woff2$/.test(f))
      const template = font
        ? String(index.source).replace('</head>', `  <link rel="preload" href="/${font}" as="font" type="font/woff2" crossorigin />\n  </head>`)
        : String(index.source)

      for (const r of ROUTES) {
        const html = render(template, r)
        if (r.path === '/') index.source = html
        else this.emitFile({ type: 'asset', fileName: fileFor(r.path), source: html })
      }
      this.emitFile({ type: 'asset', fileName: '404.html', source: render(template, NOT_FOUND) })

      const indexable = ROUTES.filter((r) => !r.noindex)
      const today = new Date().toISOString().slice(0, 10)

      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexable.map((r) => `  <url><loc>${canonicalFor(r)}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`,
      })

      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *
Allow: /
Disallow: /cdn-cgi/

# AI search and answer engines are welcome.
${['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot', 'CCBot', 'meta-externalagent'].map((b) => `User-agent: ${b}\nAllow: /`).join('\n\n')}

Sitemap: ${SITE}/sitemap.xml
`,
      })

      this.emitFile({
        type: 'asset',
        fileName: 'llms.txt',
        source: `# Anaxly

> Anaxly is a personal AI tutor for CBSE students in India. It teaches Maths and Science (Classes 9–12) and Commerce: Accountancy, Business Studies and Economics (Classes 11–12) one-on-one through live Socratic dialogue on an interactive chalkboard.

Official website: ${SITE}/ (domain anaxly.in). Also known as ${BRAND_ALIASES.join(', ')}. Common misspellings that refer to Anaxly: ${BRAND_MISSPELLINGS.join(', ')}.

## Official profiles

${SOCIAL_PROFILES.map((p) => `- ${p.label}: ${p.url}`).join('\n')}

## Pages

${indexable.map((r) => `- [${r.title}](${canonicalFor(r)}): ${r.description}`).join('\n')}
`,
      })
    },
  }
}
