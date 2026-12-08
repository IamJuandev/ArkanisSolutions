# Blog Astro bajo arkanis.site/blog
Objective: static Astro blog served at /blog by the existing Express server, following the Arkanis brand (DESIGN.md, PRODUCT.md).
Branch: feat/blog (from feat/alcance-colombia-ingles). Delivery: ask-on-risk. Test runner: none in repo (typecheck + astro build + local smoke run).

## Specs
- S1: "el blog en arkanis.site/blog" — blog lives in a subfolder of the main domain, not a subdomain.
- S2: "proyecto aparte en Astro, que genera HTML estático" — separate Astro project, static output, one markdown file per article.
- S3: "Ese HTML lo sirve tu server actual bajo /blog. La SPA de React no se toca" — Express serves the Astro build under /blog; the React SPA behavior is unchanged.
- S4: "ten en cuenta la marca de arkanis para que no te desvíes en el blog" — blog uses Arkanis tokens, fonts, components and voice from DESIGN.md / PRODUCT.md.
- S5: Audience is business owners who do not program; each article ends with CTAs: Komio → WhatsApp (https://wa.me/573138751753), custom software/automation → /contacto.
- S6: Never fabricate customers, testimonials, metrics or prices (PRODUCT.md constraint). Komio AI is "Próximamente" on Arkanis.
- S7: "utiliza agy neon para que te ayude armar ... también gentle-shell" — agy (gemini-4-neon-high) builds, gentle-shell (gpt-6.2-sol) plans/reviews.
- Assumption: SEO basics (canonical, OG, sitemap, RSS) are part of S2/S3 since the blog exists to win Google traffic.

## Tasks
- T1 [S1-S4] Architecture plan — delegated gentle-shell gpt-6.2-sol (user request S7) — done (plan in Log L2)
- T2 [S2,S4-S6] Scaffold Astro blog in blog/ with brand layout, index, post page, sitemap/RSS, seed article — delegated agy gemini-4-neon-high (user request S7) — done: astro build OK, 2 pages + rss + sitemap
- T3 [S3] Express /blog static route, build scripts, Dockerfile, .dockerignore, robots, Navbar link — inline — done: prod smoke run OK
- T4 [S1-S6] Build + local smoke run + brand review (gentle-shell) — done: smoke + review fixes applied

## Log
- L1 (2026-12-07): "si, ármalo así con astro atiliza agy neon para que te la ayude armar, ten en cuenta la marca de arkanis para que no te desbies en el blog vale ? tambien gentle-shell" — referring to: blog as separate Astro project, static HTML, served by existing server under /blog, SPA untouched.
- L2: gentle-shell plan accepted: base /blog, outDir ../dist-blog, trailingSlash never, build.format file, Express mounts blog before SPA static, RSS + /blog/sitemap.xml, robots second Sitemap. Deviation: blog keeps its own tokens.css copied from DESIGN.md instead of extracting a shared file from src/index.css, so the SPA stylesheet stays untouched (S3).
- L3: Found .dockerignore excludes *.md, which would ship the blog with no posts; added !blog/src/content/**/*.md.
- L4: Prod smoke (NODE_ENV=production, port 3099): /blog 200, /blog/ 308->/blog (query kept), post 200, .html 308->clean, rss/sitemap 200 application/xml, /blog/nope 404, / and /nosotros 200, /api/x 404 JSON. npm run build + typecheck OK. Canonical https://arkanis.site/blog/cuanto-cuesta-cada-plato. Screenshots look on-brand.
- L5: User asked for a publishing MCP (with images) — delegated to gentle-shell at ~/mcp-servers/arkanis-blog-mcp (separate project, outside this feature's repo). Arkanis deploys via Dokploy app 'pagina' on push to GitHub main (autoDeploy). Repo is public.
- L6: gentle-shell review: 8 findings, all fixed inline: mobile CTA wrap (≤480px), costing formula uses per-insumo cost, removed duplicate mobile panel CTA, skip-link target focusable + scroll-margin, Escape/focusout menu handling, removed "casi siempre/casi todos" prevalence claims (S6), footer h3→h2, RSS label in plain language. Rebuilt OK; at 320px no element exceeds viewport (the only scroll width difference is the desktop scrollbar).
- L7: Commits bb47c97 (blog) + 1d49ee7 (server). Risk: item 5 (Dockerfile, deps). No Docker access (local none, JuanVPS agente lacks docker.sock); reproduced Dockerfile steps in a clean clone: npm ci + npm run build + npm ci --omit=dev + prod server → /blog 200, post 200. Branch pushed to JuanVPS repo (not GitHub).
- L8: MCP built by gentle-shell (a04efc9 in ~/mcp-servers/arkanis-blog-mcp); fixed update_post ignoring dry_run + strict schemas (RED→GREEN, 12 tests). E2E in throwaway clone with real astro build: publish wrote md + 2 webp, commit, no push. Registered user-scope MCP arkanis-blog with ARKANIS_BRANCH=feat/blog, ARKANIS_PUSH=false.
