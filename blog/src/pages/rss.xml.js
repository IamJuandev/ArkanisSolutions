import rss from '@astrojs/rss';
import { BLOG_CANONICAL_URL, getPostPath, getPublishedPosts } from '../lib/posts';

export async function GET() {
  const posts = await getPublishedPosts();

  return rss({
    title: 'Blog de Arkanis Solutions',
    description:
      'Guías prácticas sobre costos, software a la medida y automatización para dueños de pequeños negocios en Colombia y el exterior.',
    site: BLOG_CANONICAL_URL,
    trailingSlash: false,
    customData: '<language>es-co</language>',
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: getPostPath(post.id),
      categories: post.data.tags,
    })),
  });
}
