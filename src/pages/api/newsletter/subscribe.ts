import type { APIRoute } from 'astro'

// Sites allowed to call this endpoint from the browser (the portfolio embeds the signup form).
const ALLOWED_ORIGINS = new Set([
  'https://bastienmirlicourtois.com',
  'https://www.bastienmirlicourtois.com',
  'https://thelearningmachine.dev',
  'http://localhost:8080',
  'http://localhost:4321',
])

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin')
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

export const OPTIONS: APIRoute = ({ request }) =>
  new Response(null, { status: 204, headers: corsHeaders(request) })

export const POST: APIRoute = async ({ request }) => {
  const response = await subscribe(request)
  for (const [key, value] of Object.entries(corsHeaders(request))) {
    response.headers.set(key, value)
  }
  return response
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

/**
 * Beehiiv, used when BEEHIIV_API_KEY and BEEHIIV_PUBLICATION_ID are set.
 * Double opt-in and the welcome email follow the publication settings in Beehiiv.
 */
async function subscribeWithBeehiiv(
  email: string,
  request: Request,
  apiKey: string,
  publicationId: string,
): Promise<Response> {
  const base = `https://api.beehiiv.com/v2/publications/${publicationId}/subscriptions`
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  }

  const existing = await fetch(
    `${base}/by_email/${encodeURIComponent(email)}`,
    { headers },
  )
  if (existing.ok) {
    const { data } = (await existing.json()) as { data?: { status?: string } }
    if (data?.status === 'active') {
      return json({
        message: 'Already subscribed! Enjoy :)',
        success: true,
        alreadySubscribed: true,
      })
    }
  }

  const origin = request.headers.get('origin')
  const res = await fetch(base, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email,
      reactivate_existing: true,
      send_welcome_email: true,
      utm_source: origin ? new URL(origin).hostname : 'thelearningmachine.dev',
      utm_medium: 'website',
      referring_site: request.headers.get('referer') ?? origin ?? '',
    }),
  })

  if (!res.ok) {
    console.error('Beehiiv API error:', res.status, await res.text())
    if (res.status === 400) return json({ error: 'Invalid email format' }, 400)
    return json({ error: 'Failed to subscribe to newsletter' }, 502)
  }

  return json({
    message:
      'Successfully subscribed! Please check your email to confirm your subscription.',
    success: true,
  })
}

/** Beehiiv when configured, otherwise the previous Brevo double opt-in flow. */
async function subscribe(request: Request): Promise<Response> {
  try {
    const { email } = await request.json()

    // Validate email
    if (!email || typeof email !== 'string') {
      return new Response(JSON.stringify({ error: 'Email is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) {
      return new Response(JSON.stringify({ error: 'Invalid email format' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const beehiivKey = import.meta.env.BEEHIIV_API_KEY
    const beehiivPublication = import.meta.env.BEEHIIV_PUBLICATION_ID
    if (beehiivKey && beehiivPublication) {
      return await subscribeWithBeehiiv(
        email.trim().toLowerCase(),
        request,
        beehiivKey,
        beehiivPublication,
      )
    }

    // Get configuration from environment variables
    const brevoApiKey = import.meta.env.BREVO_API_KEY
    const brevoListId = import.meta.env.BREVO_LIST_ID
    const brevoTemplateId = import.meta.env.BREVO_TEMPLATE_ID || '5'
    const siteUrl =
      import.meta.env.SITE_URL ||
      import.meta.env.PUBLIC_SITE_URL ||
      'https://thelearningmachine.dev'

    if (!brevoApiKey) {
      console.error('BREVO_API_KEY is not configured')
      return new Response(
        JSON.stringify({ error: 'Newsletter service is not configured' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      )
    }

    const templateId = parseInt(brevoTemplateId, 10)
    const listId = brevoListId ? parseInt(brevoListId, 10) : null

    if (isNaN(templateId)) {
      return new Response(
        JSON.stringify({ error: 'Template ID is required for double opt-in' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      )
    }

    if (!listId || isNaN(listId)) {
      return new Response(
        JSON.stringify({ error: 'List ID is required for double opt-in' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      )
    }

    const normalizedEmail = email.trim().toLowerCase()

    // First, check if contact already exists and is in the list
    const checkResponse = await fetch(
      `https://api.brevo.com/v3/contacts/${encodeURIComponent(normalizedEmail)}`,
      {
        method: 'GET',
        headers: {
          'api-key': brevoApiKey,
        },
      },
    )

    if (checkResponse.ok) {
      const contactInfo = await checkResponse.json()
      if (contactInfo.listIds?.includes(listId)) {
        return new Response(
          JSON.stringify({
            message: 'Already subscribed! Enjoy :)',
            success: true,
            alreadySubscribed: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
    }

    // Prepare double opt-in request
    const contactData = {
      email: normalizedEmail,
      includeListIds: [listId],
      templateId: templateId,
      redirectionUrl: `${siteUrl}/newsletter/confirmed`,
      updateEnabled: true,
    }

    // Call Brevo double opt-in confirmation endpoint
    const brevoResponse = await fetch(
      'https://api.brevo.com/v3/contacts/doubleOptinConfirmation',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': brevoApiKey,
        },
        body: JSON.stringify(contactData),
      },
    )

    // Handle responses
    if (!brevoResponse.ok) {
      // Contact already exists - already subscribed
      if (brevoResponse.status === 409) {
        return new Response(
          JSON.stringify({
            message: 'You are already subscribed to the newsletter. Enjoy :)',
            success: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      // Parse error response
      let brevoData: Record<string, unknown> = {}
      const contentType = brevoResponse.headers.get('content-type')
      if (contentType?.includes('application/json')) {
        try {
          const text = await brevoResponse.text()
          if (text) {
            brevoData = JSON.parse(text)
          }
        } catch (e) {
          console.error('Failed to parse Brevo error response:', e)
        }
      }

      const errorMessage =
        (brevoData?.message as string) || 'Failed to subscribe to newsletter'
      console.error('Brevo API error:', {
        status: brevoResponse.status,
        statusText: brevoResponse.statusText,
        data: brevoData,
      })

      return new Response(JSON.stringify({ error: errorMessage }), {
        status: brevoResponse.status || 500,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    // Success - Contact added and confirmation email sent
    return new Response(
      JSON.stringify({
        message:
          'Successfully subscribed! Please check your email to confirm your subscription.',
        success: true,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  } catch (error) {
    console.error('Newsletter subscription error:', error)
    return new Response(
      JSON.stringify({
        error:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred',
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    )
  }
}
