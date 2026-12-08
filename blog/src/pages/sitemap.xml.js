import { BLOG_CANONICAL_URL, getAbsolutePostUrl, getPublishedPosts } from '../lib/posts';

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

export async function GET() {
  const posts = await getPublishedPosts();

  const latestDate = posts.reduce((latest, post) => {
    const candidate = post.data.updatedDate ?? post.data.pubDate;
    return !latest || candidate > latest ? candidate : latest;
  }, null);

  const urls = [
    {
      loc: BLOG_CANONICAL_URL,
      lastmod: latestDate ? toIsoDate(latestDate) : null,
    },
    ...posts.map((post) => ({
      loc: getAbsolutePostUrl(post.id),
      lastmod: toIsoDate(post.data.updatedDate ?? post.data.pubDate),
    })),
  ];

  const entriesXml = urls
    .map((entry) => {
      const lastmodTag = entry.lastmod ? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
      return `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>${lastmodTag}\n  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entriesXml}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
}
