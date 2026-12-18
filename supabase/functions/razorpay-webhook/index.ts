import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Razorpay subscription webhook. Deploy with JWT verification OFF: Razorpay cannot send a Supabase JWT,
// so every request is authenticated by its X-Razorpay-Signature (HMAC-SHA256 of the raw body).
// Secrets: RAZORPAY_WEBHOOK_SECRET. Subscribe the webhook to the subscription.* events.

const GRACE_DAYS = 7

const encoder = new TextEncoder()

async function hmacHex(secret: string, body: string) {
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(body))
    return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('')
}

// Constant-time comparison so the signature cannot be guessed byte by byte
function safeEqual(a: string, b: string) {
    if (a.length !== b.length) return false
    let diff = 0
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
    return diff === 0
}

Deno.serve(async (req) => {
    if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')
    if (!supabaseUrl || !serviceRoleKey || !webhookSecret) {
        return new Response('Webhook not configured', { status: 500 })
    }

    const body = await req.text()
    const signature = req.headers.get('x-razorpay-signature') || ''
    if (!safeEqual(await hmacHex(webhookSecret, body), signature)) {
        return new Response('Invalid signature', { status: 401 })
    }

    const event = JSON.parse(body)
    const sub = event?.payload?.subscription?.entity
    if (!sub?.id) return new Response('ignored', { status: 200 })

    // The subscription's own status is the source of truth, so a repeated event is harmless.
    // shortcut: an older event delivered after a newer one can apply a stale status; add event-time ordering if that shows up.
    let patch: Record<string, unknown> | null = null
    if (sub.status === 'active' || sub.status === 'authenticated') {
        patch = { billing_status: sub.status, grace_until: null }
    } else if (sub.status === 'pending' || sub.status === 'halted') {
        patch = { billing_status: sub.status, grace_until: 'start' } // resolved below: keep an already-running grace period
    } else if (['cancelled', 'completed', 'expired'].includes(sub.status)) {
        // Back to "no subscription": the gym can write only while its trial lasts (or if billing-exempt).
        patch = { razorpay_subscription_id: null, billing_interval: null, billing_status: null, grace_until: null }
    }
    if (!patch) return new Response('ignored', { status: 200 })

    const admin = createClient(supabaseUrl, serviceRoleKey)
    const { data: gym, error: findErr } = await admin
        .from('gyms')
        .select('id, grace_until')
        .eq('razorpay_subscription_id', sub.id)
        .maybeSingle()
    if (findErr) return new Response(findErr.message, { status: 500 }) // non-2xx: Razorpay retries
    if (!gym) return new Response('unknown subscription', { status: 200 })

    if (patch.grace_until === 'start') {
        patch.grace_until = gym.grace_until ?? new Date(Date.now() + GRACE_DAYS * 86_400_000).toISOString()
    }

    const { error: updateErr } = await admin.from('gyms').update(patch).eq('id', gym.id)
    if (updateErr) return new Response(updateErr.message, { status: 500 })

    return new Response('ok', { status: 200 })
})
