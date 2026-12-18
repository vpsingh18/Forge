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

        // One live subscription per gym. An abandoned (never paid) checkout can be replaced.
        const existingId = profile.gyms?.razorpay_subscription_id
        if (existingId) {
            const res = await fetch(`https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(existingId)}`, {
                headers: { Authorization: auth },
            })
            if (res.ok) {
                const existing = await res.json()
                if (['authenticated', 'active', 'pending', 'halted', 'paused'].includes(existing.status)) {
                    return json({ error: 'This gym already has a subscription.' }, 409)
                }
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
        const { error: updateErr } = await adminClient
            .from('gyms')
            .update({ razorpay_subscription_id: created.id, billing_interval: interval, billing_status: created.status })
            .eq('id', profile.gym_id)
        if (updateErr) return json({ error: updateErr.message }, 500)

        return json({ subscriptionId: created.id, keyId })
    } catch (err) {
        return json({ error: err?.message || 'Unexpected server error.' }, 500)
    }
})
