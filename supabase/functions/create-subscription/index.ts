import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Creates a Razorpay subscription for the caller's gym and returns what Razorpay Checkout needs.
// Secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_PLAN_MONTHLY, RAZORPAY_PLAN_YEARLY.
// Prices live in the Razorpay plans, not here.

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

// Razorpay requires a fixed number of billing cycles; these are ~10 years.
const TOTAL_COUNT = { monthly: 120, yearly: 10 }

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL')
        const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
        const keyId = Deno.env.get('RAZORPAY_KEY_ID')
        const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')
        const plans = {
            monthly: Deno.env.get('RAZORPAY_PLAN_MONTHLY'),
            yearly: Deno.env.get('RAZORPAY_PLAN_YEARLY'),
        }

        if (!supabaseUrl || !anonKey || !serviceRoleKey) {
            return json({ error: 'Missing Supabase server environment variables.' }, 500)
        }
        if (!keyId || !keySecret || !plans.monthly || !plans.yearly) {
            return json({ error: 'Billing is not configured yet (Razorpay keys or plans missing).' }, 503)
        }

        const authHeader = req.headers.get('Authorization')
        if (!authHeader) return json({ error: 'Missing authorization header.' }, 401)

        const callerClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
        const { data: { user: caller }, error: callerErr } = await callerClient.auth.getUser()
        if (callerErr || !caller) return json({ error: 'Unauthorized caller.' }, 401)

        const adminClient = createClient(supabaseUrl, serviceRoleKey)
        const { data: profile } = await adminClient
            .from('profiles')
            .select('role, gym_id, deleted_at, gyms(razorpay_subscription_id)')
            .eq('id', caller.id)
            .maybeSingle()

        if (profile?.role !== 'owner' || !profile.gym_id || profile.deleted_at) {
            return json({ error: 'Only gym owners can manage the subscription.' }, 403)
        }

        const { interval } = await req.json()
        if (interval !== 'monthly' && interval !== 'yearly') {
            return json({ error: 'Choose a monthly or yearly plan.' }, 400)
        }

        const auth = `Basic ${btoa(`${keyId}:${keySecret}`)}`

        // One subscription per gym that can still be paid: the webhook ignores a payment for any other one.
        // So if the old one can't be checked or cancelled, stop instead of replacing it.
        const existingId = profile.gyms?.razorpay_subscription_id
        if (existingId) {
            const existingUrl = `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(existingId)}`
            const res = await fetch(existingUrl, { headers: { Authorization: auth } })
            if (!res.ok) {
                return json({ error: 'Could not check your current subscription with Razorpay. Please try again in a few minutes.' }, 502)
            }
            const existing = await res.json()
            if (existing.status === 'created') {
                // Never paid. Same plan: reopen it, so paying in either window counts. Other plan: cancel it first.
                if (existing.plan_id === plans[interval]) return json({ subscriptionId: existingId, keyId })
                const cancelRes = await fetch(`${existingUrl}/cancel`, {
                    method: 'POST',
                    headers: { Authorization: auth, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cancel_at_cycle_end: false }),
                })
                if (!cancelRes.ok) {
                    return json({ error: 'Could not cancel your earlier unpaid checkout. Please try again in a few minutes.' }, 502)
                }
            } else if (!['cancelled', 'completed', 'expired'].includes(existing.status)) {
                return json({ error: 'This gym already has a subscription.' }, 409)
            }
        }

        const createRes = await fetch('https://api.razorpay.com/v1/subscriptions', {
            method: 'POST',
            headers: { Authorization: auth, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                plan_id: plans[interval],
                total_count: TOTAL_COUNT[interval],
                customer_notify: 1,
                notes: { gym_id: profile.gym_id },
            }),
        })
        const created = await createRes.json()
        if (!createRes.ok) {
            return json({ error: created?.error?.description || 'Could not create the subscription.' }, 502)
        }

        // Stored before checkout opens, so the webhook can always find the gym by subscription id.
        // Only if no other window stored one meanwhile (null: the webhook may already have cleared the cancelled one).
        const { data: stored, error: updateErr } = await adminClient
            .from('gyms')
            .update({ razorpay_subscription_id: created.id, billing_interval: interval, billing_status: created.status })
            .eq('id', profile.gym_id)
            .or(`razorpay_subscription_id.is.null${existingId ? `,razorpay_subscription_id.eq.${existingId}` : ''}`)
            .select('id')
        if (updateErr) return json({ error: updateErr.message }, 500)
        if (!stored.length) return json({ error: 'A checkout is already open in another window. Use that one, or try again.' }, 409)

        return json({ subscriptionId: created.id, keyId })
    } catch (err) {
        return json({ error: err?.message || 'Unexpected server error.' }, 500)
    }
})
