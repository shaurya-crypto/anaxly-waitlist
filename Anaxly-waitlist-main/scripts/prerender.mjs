// Replace each dist/<route>.html #root summary with the real server-rendered app markup.
import { readFile, writeFile, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const { element, prerenderToNodeStream, ROUTES } = await import(pathToFileURL(path.join(root, 'dist-ssr/entry-server.js')).href)

async function render(url) {
  const { prelude } = await prerenderToNodeStream(element(url))
  const chunks = []
  for await (const c of prelude) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks).toString('utf8')
}

for (const r of ROUTES) {
  if (r.noindex) continue
  const file = path.join(root, 'dist', r.path === '/' ? 'index.html' : `${r.path.slice(1)}.html`)
  const html = await readFile(file, 'utf8')
  const app = await render(r.path)
  const out = html.replace(/<!--app-->[\s\S]*?<!--\/app-->/, () => app)
  if (out === html) throw new Error(`prerender: #root not found in ${file}`)
  await writeFile(file, out)
  console.log(`prerendered ${r.path} (${app.length} bytes)`)
}
await rm(path.join(root, 'dist-ssr'), { recursive: true, force: true })
