import { getCollection, type CollectionEntry } from 'astro:content';

export type BlogPost = CollectionEntry<'posts'>;

export const SITE_URL = 'https://arkanis.site';
export const BLOG_BASE_PATH = '/blog';
export const BLOG_CANONICAL_URL = `${SITE_URL}${BLOG_BASE_PATH}`;
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.jpg`;

/**
 * Returns all published posts (draft: false), sorted newest first.
 * Shared across the index, post pages, RSS feed, and sitemap.
 */
export async function getPublishedPosts(): Promise<BlogPost[]> {
  const posts = await getCollection('posts', ({ data }) => !data.draft);
  return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

export function getPostPath(slug: string): string {
  return `${BLOG_BASE_PATH}/${slug}`;
}

export function getAbsolutePostUrl(slug: string): string {
  return `${SITE_URL}${getPostPath(slug)}`;
}

export function resolveAbsoluteUrl(pathOrUrl?: string): string {
  if (!pathOrUrl) return DEFAULT_OG_IMAGE;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const normalized = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${SITE_URL}${normalized}`;
}

export function formatPostDate(date: Date): string {
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function estimateReadingMinutes(body?: string): number {
  if (!body) return 1;
  const words = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]()-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}
