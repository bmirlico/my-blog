import type { APIRoute } from 'astro'
import posts from '@/data/ghost-import.json'

// TEMPORARY: a read-only Ghost Content API for the 3 articles, so Beehiiv's Ghost importer can pull them.
// Remove once the import is done.

const SITE = 'https://thelearningmachine.dev'
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })

function paginate<T>(items: T[], url: URL) {
  const rawLimit = url.searchParams.get('limit') ?? '15'
  const limit =
    rawLimit === 'all'
      ? Math.max(items.length, 1)
      : Math.max(1, Number(rawLimit) || 15)
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
  const pages = Math.max(1, Math.ceil(items.length / limit))
  return {
    items: items.slice((page - 1) * limit, page * limit),
    meta: {
      pagination: {
        page,
        limit: rawLimit === 'all' ? 'all' : limit,
        pages,
        total: items.length,
        next: page < pages ? page + 1 : null,
        prev: page > 1 ? page - 1 : null,
      },
    },
  }
}

export const GET: APIRoute = ({ params, url, request }) => {
  console.log(
    '[ghost-import]',
    url.pathname + url.search,
    request.headers.get('user-agent'),
  )
  if (!url.searchParams.get('key')) {
    return json(
      {
        errors: [
          { message: 'Authorization failed', type: 'NoPermissionError' },
        ],
      },
      403,
    )
  }
  const parts = (params.path ?? '').split('/').filter(Boolean)
  const sorted = [...posts].sort((a, b) =>
    b.published_at.localeCompare(a.published_at),
  )
  const [resource, a, b] = parts

  if (resource === 'posts') {
    if (a === 'slug' && b) {
      const post = sorted.find((p) => p.slug === b)
      return post
        ? json({ posts: [post] })
        : json(
            {
              errors: [
                { message: 'Resource not found', type: 'NotFoundError' },
              ],
            },
            404,
          )
    }
    if (a) {
      const post = sorted.find((p) => p.id === a)
      return post
        ? json({ posts: [post] })
        : json(
            {
              errors: [
                { message: 'Resource not found', type: 'NotFoundError' },
              ],
            },
            404,
          )
    }
    const { items, meta } = paginate(sorted, url)
    return json({ posts: items, meta })
  }
  if (resource === 'authors') {
    const { items, meta } = paginate([sorted[0].primary_author], url)
    return json({ authors: items, meta })
  }
  if (resource === 'settings') {
    return json({
      settings: {
        title: 'The Learning Machine',
        description: "What I didn't understand the first time, written down.",
        logo: null,
        icon: null,
        cover_image: null,
        lang: 'en',
        timezone: 'Europe/Paris',
        url: `${SITE}/`,
        navigation: [],
        secondary_navigation: [],
        members_support_address: 'noreply',
      },
      meta: {},
    })
  }
  if (
    resource &&
    ['tags', 'pages', 'tiers', 'newsletters', 'offers'].includes(resource)
  ) {
    const { meta } = paginate([], url)
    return json({ [resource]: [], meta })
  }
  return json(
    { errors: [{ message: 'Resource not found', type: 'NotFoundError' }] },
    404,
  )
}
