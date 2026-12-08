import express from 'express'
import cors from 'cors'
import { existsSync, readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import {
  closeDb,
  markNotified,
  pendingNotifications,
  recordNotifyFailure,
  recordSubmission,
  stats,
} from './db.js'
// Generated from emails/ by `npm run build:emails`.
import { internalAlert, leadConfirmation } from './emails.mjs'
// Shared with the React landings (src/content/landings.ts).
import routeLandings from './content/landings.json' with { type: 'json' }

const __dirname = dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = process.env.PORT || 3001
// Overridable so the contact flow can be exercised against a local webhook
// without creating real leads in production n8n.
const N8N_WEBHOOK = process.env.N8N_WEBHOOK_URL
  || 'https://n8n.arkanis.site/webhook/fd0b0e50-2248-4803-9c5b-0f1b8acffa8c'
// Shared secret proving a request came from this server. The workflow sends
// arbitrary HTML from the company address, so an unauthenticated webhook is an
// open relay for anyone who reads the repository. The URL itself is not a
// secret and stays in source; this value must only ever come from the
// environment.
const N8N_WEBHOOK_SECRET = process.env.N8N_WEBHOOK_SECRET || ''
const WEBHOOK_TIMEOUT_MS = 10_000
const NOTIFY_MAX_ATTEMPTS = 8
const NOTIFY_SWEEP_MS = Number(process.env.NOTIFY_SWEEP_MS || 60_000)
const NOTIFY_SWEEP_BATCH = 20
const SITE_URL = 'https://arkanis.site'
const FIELD_LIMITS = {
  name: 120,
  email: 254,
  company: 160,
  service: 120,
  message: 4_000,
}

const ROUTE_SEO = {
  '/': {
    heading: 'Desarrollo de software a la medida e integración de IA para pequeños negocios en Colombia',
    title: 'Software a la medida e integración de IA en Colombia | Arkanis Solutions',
    description: 'Software a la medida, automatización con IA y desarrollo web para pequeños negocios de Colombia y el exterior. Mirá Komio y Directorio Terrario funcionando y pedí tu diagnóstico gratis.',
    canonical: `${SITE_URL}/`,
    image: `${SITE_URL}/og-image.jpg`,
    imageAlt: 'Arkanis Solutions transforma operaciones empresariales con tecnología.',
  },
  '/nosotros': {
    title: 'Nosotros | Arkanis Solutions',
    description: 'Conocé la misión, visión y principios con los que Arkanis Solutions acompaña la modernización de pymes en toda Colombia y el exterior.',
    canonical: `${SITE_URL}/nosotros`,
    image: `${SITE_URL}/og-image.jpg`,
    imageAlt: 'Arkanis Solutions acompaña empresas de Colombia con tecnología útil.',
  },
  '/que-hacemos': {
    title: 'Desarrollo web, software y automatización | Arkanis Solutions',
    description: 'Desarrollo web, software a la medida, automatización de procesos y consultoría tecnológica para empresas de toda Colombia y el exterior.',
    canonical: `${SITE_URL}/que-hacemos`,
    image: `${SITE_URL}/og-image.jpg`,
    imageAlt: 'Servicios digitales y de automatización de Arkanis Solutions.',
  },
  '/como-trabajamos': {
    title: 'Cómo trabajamos | Arkanis Solutions',
    description: 'Diagnóstico, priorización, diseño, construcción y evolución de sistemas digitales adaptados a cada empresa.',
    canonical: `${SITE_URL}/como-trabajamos`,
    image: `${SITE_URL}/og-image.jpg`,
    imageAlt: 'Proceso de trabajo de Arkanis Solutions.',
  },
  '/flujo': {
    title: 'Diagnóstico y automatización de procesos | Arkanis Solutions',
    description: 'Arkanis identifica el desorden operativo, define responsables y convierte tareas dispersas en procesos visibles y automatizables.',
    canonical: `${SITE_URL}/flujo`,
    image: `${SITE_URL}/og-image.jpg`,
    imageAlt: 'Comparación entre una operación dispersa y un proceso organizado por Arkanis.',
  },
  '/proyectos': {
    title: 'Proyectos de desarrollo web y software | Arkanis Solutions',
    description: 'Casos reales y productos funcionales construidos por Arkanis Solutions para operaciones empresariales concretas.',
    canonical: `${SITE_URL}/proyectos`,
    image: `${SITE_URL}/og-image.jpg`,
    imageAlt: 'Proyectos destacados de Arkanis Solutions.',
  },
  '/contacto': {
    title: 'Solicitar diagnóstico tecnológico | Arkanis Solutions',
    description: 'Contanos dónde está la fricción en tu empresa y conversemos sobre una ruta tecnológica clara y realista.',
    canonical: `${SITE_URL}/contacto`,
    image: `${SITE_URL}/og-image.jpg`,
    imageAlt: 'Formulario de diagnóstico de Arkanis Solutions.',
  },
  '/privacidad': {
    title: 'Política de tratamiento de datos personales | Arkanis Solutions',
    description: 'Qué datos personales recoge Arkanis Solutions, con qué finalidad los trata y cómo ejercer tus derechos según la Ley 1581 de 2012.',
    canonical: `${SITE_URL}/privacidad`,
    image: `${SITE_URL}/og-image.jpg`,
    imageAlt: 'Política de tratamiento de datos personales de Arkanis Solutions.',
  },
  '/proyectos/directorio-terrario': {
    title: 'Directorio Terrario | Caso de estudio de Arkanis Solutions',
    description: 'Directorio mobile-first para huéspedes Airbnb, implementado por Arkanis Solutions en tres sedes de Armenia.',
    canonical: `${SITE_URL}/proyectos/directorio-terrario`,
    image: `${SITE_URL}/projects/terrario-home.png`,
    imageAlt: 'Directorio Terrario muestra lugares útiles para huéspedes desde una experiencia móvil.',
  },
  '/productos/sistema-gestion-restaurantes': {
    title: 'Komio: software para restaurantes en Colombia | Arkanis Solutions',
    description: 'Komio, el sistema de gestión para restaurantes de Arkanis: comandas, mesas, caja, inventario y facturación electrónica DIAN. Probá la demo.',
    canonical: `${SITE_URL}/productos/sistema-gestion-restaurantes`,
    image: `${SITE_URL}/capturas_komio/salon-escritorio.webp`,
    imageAlt: 'Zona de pedidos de Komio, el software para restaurantes de Arkanis Solutions.',
  },
}


const replaceSeoTag = (html, key, replacement) => (
  html.replace(new RegExp(`<[^>]+data-seo="${key}"[^>]*>`), replacement)
)

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')

// Server-side copy of a landing's main content. Crawlers that do not run
// JavaScript (and AI answer engines) read this; React replaces it on mount.
const renderLandingContent = (landing) => {
  const list = (items) => `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
  const stages = landing.stages.map((stage) => [
    `<h3>${escapeHtml(`${stage.number} ${stage.name}: ${stage.title}`)}</h3>`,
    `<p>${escapeHtml(stage.description)}</p>`,
    `<p>Recibís:</p>${list(stage.deliverables)}`,
    stage.proof ? `<p>${escapeHtml(`${stage.proof.name}: ${stage.proof.text}`)}</p>` : '',
  ].join('')).join('')
  const services = landing.services
    .map((service) => `<h3>${escapeHtml(service.name)}</h3><p>${escapeHtml(service.description)}</p>`)
    .join('')
  const faq = landing.faq
    .map((item) => `<h3>${escapeHtml(item.question)}</h3><p>${escapeHtml(item.answer)}</p>`)
    .join('')

  return [
    `<p>${escapeHtml(landing.lead)}</p>`,
    `<h2>${escapeHtml(landing.stagesTitle)}</h2>${stages}`,
    `<h2>${escapeHtml(landing.servicesTitle)}</h2>${services}`,
    `<h2>Preguntas frecuentes</h2>${faq}`,
    `<h2>${escapeHtml(landing.cta.heading)}</h2><p>${escapeHtml(landing.cta.text)}</p>`,
    `<p><a href="/contacto">${escapeHtml(landing.cta.button)}</a></p>`,
  ].join('')
}

const faqJsonLd = (landing) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: landing.faq.map((item) => ({
    '@type': 'Question',
    name: item.question,
    acceptedAnswer: { '@type': 'Answer', text: item.answer },
  })),
})

for (const landing of routeLandings) {
  ROUTE_SEO[landing.path] = {
    heading: landing.heading,
    title: landing.title,
    description: landing.description,
    canonical: `${SITE_URL}${landing.path}`,
    image: `${SITE_URL}/og-image.jpg`,
    imageAlt: landing.heading,
    content: renderLandingContent(landing),
    jsonLd: faqJsonLd(landing),
  }
}

// Rewrites the text inside an element, keeping its attributes untouched.
const replaceSeoText = (html, tag, key, text) => html.replace(
  new RegExp(`(<${tag} data-seo="${key}"[^>]*>)[\\s\\S]*?(</${tag}>)`),
  `$1${escapeHtml(text)}$2`,
)

const renderSeoDocument = (template, {
  heading,
  title,
  description,
  canonical,
  image,
  imageAlt,
  robots = 'index, follow',
  content,
  jsonLd,
}) => {
  let html = template.replace(
    /<title data-seo="title">[^<]*<\/title>/,
    `<title data-seo="title">${title}</title>`,
  )
  html = replaceSeoTag(html, 'robots', `<meta data-seo="robots" name="robots" content="${robots}" />`)
  html = replaceSeoTag(html, 'description', `<meta data-seo="description" name="description" content="${description}" />`)
  html = replaceSeoTag(html, 'og-title', `<meta data-seo="og-title" property="og:title" content="${title}" />`)
  html = replaceSeoTag(html, 'og-description', `<meta data-seo="og-description" property="og:description" content="${description}" />`)
  html = replaceSeoTag(html, 'og-image', `<meta data-seo="og-image" property="og:image" content="${image}" />`)
  html = replaceSeoTag(html, 'og-image-alt', `<meta data-seo="og-image-alt" property="og:image:alt" content="${imageAlt}" />`)
  html = replaceSeoTag(html, 'twitter-title', `<meta data-seo="twitter-title" name="twitter:title" content="${title}" />`)
  html = replaceSeoTag(html, 'twitter-description', `<meta data-seo="twitter-description" name="twitter:description" content="${description}" />`)
  html = replaceSeoTag(html, 'twitter-image', `<meta data-seo="twitter-image" name="twitter:image" content="${image}" />`)

  // Pre-mount fallback inside #root: crawlers that do not run JavaScript read
  // this, so each route needs its own H1 rather than the home page one.
  html = replaceSeoText(html, 'h1', 'fallback-heading', heading ?? title.split('|')[0].trim())
  html = replaceSeoText(html, 'p', 'fallback-lead', description)
  if (content) {
    // Replacer functions keep "$" sequences in the content from acting as replacement patterns.
    html = html.replace('<div data-seo="fallback-content"></div>', () => `<div data-seo="fallback-content" class="boot-fallback-content">${content}</div>`)
  }
  if (jsonLd) {
    // Escape "<" so the payload can never close the script tag early.
    const payload = JSON.stringify(jsonLd).replace(/</g, '\\u003c')
    html = html.replace('</head>', () => `<script type="application/ld+json">${payload}</script>\n  </head>`)
  }

  if (canonical) {
    html = replaceSeoTag(html, 'canonical', `<link data-seo="canonical" rel="canonical" href="${canonical}" />`)
    html = replaceSeoTag(html, 'og-url', `<meta data-seo="og-url" property="og:url" content="${canonical}" />`)
  } else {
    html = html
      .replace(/\s*<[^>]+data-seo="canonical"[^>]*>/, '')
      .replace(/\s*<[^>]+data-seo="og-url"[^>]*>/, '')
  }

  return html
}

const normalizeField = (value, maxLength, required = false) => {
  if (value === undefined || value === null) return required ? null : ''
  if (typeof value !== 'string') return null

  const normalized = value.trim()
  if ((required && !normalized) || normalized.length > maxLength) return null
  return normalized
}

app.use(cors())
app.use(express.json({ limit: '16kb' }))

app.post('/api/contact', async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Invalid request body' })
  }

  const name = normalizeField(req.body.name, FIELD_LIMITS.name, true)
  const email = normalizeField(req.body.email, FIELD_LIMITS.email, true)
  const company = normalizeField(req.body.company, FIELD_LIMITS.company)
  const service = normalizeField(req.body.service, FIELD_LIMITS.service)
  const message = normalizeField(req.body.message, FIELD_LIMITS.message, true)

  if (!name || !email || company === null || service === null || !message) {
    return res.status(400).json({ error: 'Invalid contact fields' })
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailPattern.test(email)) {
    return res.status(400).json({ error: 'Invalid email address' })
  }

  // Ley 1581 de 2012 requires prior, express and informed authorization before
  // personal data is processed. A checkbox that only lives in the browser
  // proves nothing, so the server refuses submissions without it and records
  // when the authorization was given.
  if (req.body.dataConsent !== true) {
    return res.status(400).json({ error: 'Data processing authorization is required' })
  }
  const consentedAt = new Date().toISOString()

  // Persist before answering. The local database is the source of truth, so a
  // notification outage can never cost a lead: the row already exists and the
  // sweep below will deliver it once the webhook recovers.
  let id
  try {
    id = recordSubmission({ name, email, company, service, message, consentedAt })
  } catch (err) {
    console.error('failed to persist submission:', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'Could not store the request' })
  }

  res.json({ success: true })

  // Fire and forget: the visitor already has their answer.
  notify({ id, name, email, company, service, message, consented_at: consentedAt, notify_attempts: 0 })
})

const notify = async (row) => {
  try {
    // The templates live in emails/ and are rendered here rather than written
    // as HTML inside n8n, so the design is versioned with the code and can be
    // previewed locally. n8n only delivers what it is handed.
    const [confirmation, internal] = await Promise.all([
      leadConfirmation({
        name: row.name,
        company: row.company,
        service: row.service,
        message: row.message,
      }),
      internalAlert({
        submissionId: row.id,
        name: row.name,
        email: row.email,
        company: row.company,
        service: row.service,
        message: row.message,
        consentedAt: row.consented_at,
      }),
    ])

    const webhookRes = await fetch(N8N_WEBHOOK, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(N8N_WEBHOOK_SECRET ? { 'x-arkanis-signature': N8N_WEBHOOK_SECRET } : {}),
      },
      body: JSON.stringify({
        submissionId: row.id,
        name: row.name,
        email: row.email,
        company: row.company,
        service: row.service,
        message: row.message,
        consentedAt: row.consented_at,
        confirmation,
        internal,
      }),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    })

    if (!webhookRes.ok) throw new Error(`webhook responded ${webhookRes.status}`)
    markNotified(row.id)
    return true
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    console.error(`notification failed for submission ${row.id}: ${reason}`)
    recordNotifyFailure(row.id, row.notify_attempts, reason)
    return false
  }
}

let sweeping = false
const sweepPendingNotifications = async () => {
  if (sweeping) return
  sweeping = true
  try {
    const pending = pendingNotifications(NOTIFY_MAX_ATTEMPTS, NOTIFY_SWEEP_BATCH)
    for (const row of pending) await notify(row)
    if (pending.length) console.log(`retried ${pending.length} pending notification(s)`)
  } catch (err) {
    console.error('notification sweep failed:', err instanceof Error ? err.message : err)
  } finally {
    sweeping = false
  }
}

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found' })
})

// Serve React build in production
if (process.env.NODE_ENV === 'production') {
  const distPath = join(__dirname, '../dist')
  const htmlTemplate = readFileSync(join(distPath, 'index.html'), 'utf8')

  // Static Astro blog (blog/ builds into dist-blog/), served under /blog with
  // clean URLs: no trailing slash and no .html suffix, like the SPA routes.
  const blogDistPath = join(__dirname, '../dist-blog')
  if (existsSync(blogDistPath)) {
    app.use('/blog', (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next()
      const requestPath = req.originalUrl.split('?')[0]
      const cleanPath = requestPath.replace(/\/+$/, '').replace(/\.html$/, '') || '/blog'
      if (requestPath !== cleanPath) {
        const queryIndex = req.originalUrl.indexOf('?')
        const query = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : ''
        return res.redirect(308, `${cleanPath}${query}`)
      }
      if (req.path === '/') return res.sendFile(join(blogDistPath, 'index.html'))
      next()
    })
    app.use('/blog', express.static(blogDistPath, { index: false, redirect: false, extensions: ['html'] }))
  }

  app.use(express.static(distPath, { index: false }))
  // Renamed routes: keep old URLs (and their search ranking) pointing at the new ones.
  const MOVED_ROUTES = { '/desarrollo-web-armenia': '/desarrollo-web-colombia' }
  app.get(Object.keys(MOVED_ROUTES).flatMap((path) => [path, `${path}/`]), (req, res) => {
    const queryIndex = req.originalUrl.indexOf('?')
    const query = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : ''
    res.redirect(301, `${MOVED_ROUTES[req.path.replace(/\/+$/, '')]}${query}`)
  })
  app.get(Object.keys(ROUTE_SEO), (req, res) => {
    const routePath = req.path.replace(/\/+$/, '') || '/'

    if (req.path !== routePath) {
      const queryIndex = req.originalUrl.indexOf('?')
      const query = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : ''
      return res.redirect(308, `${routePath}${query}`)
    }

    res.type('html').send(renderSeoDocument(htmlTemplate, ROUTE_SEO[routePath]))
  })
  app.get('*', (req, res) => {
    res.status(404).type('html').send(renderSeoDocument(htmlTemplate, {
      title: 'Página no encontrada | Arkanis Solutions',
      description: 'La página solicitada no existe o fue movida.',
      canonical: null,
      image: `${SITE_URL}/og-image.jpg`,
      imageAlt: 'Arkanis Solutions transforma operaciones empresariales con tecnología.',
      robots: 'noindex, follow',
    }))
  })
}

const server = app.listen(PORT, () => {
  const { total, pending } = stats()
  console.log(`Server running on http://localhost:${PORT}`)
  console.log(`submissions stored: ${total}, pending notification: ${pending ?? 0}`)
  if (!N8N_WEBHOOK_SECRET) {
    console.warn('WARNING: N8N_WEBHOOK_SECRET is unset — notifications will be sent unsigned')
  }
})

const sweepTimer = setInterval(sweepPendingNotifications, NOTIFY_SWEEP_MS)
sweepTimer.unref()
sweepPendingNotifications()

const shutdown = () => {
  clearInterval(sweepTimer)
  server.close(() => {
    closeDb()
    process.exit(0)
  })
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
