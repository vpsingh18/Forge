import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Owner-typed values go into the email HTML; escape them so they render as text, not markup
const escapeHtml = (value: unknown) =>
    String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL')
        const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
        const resendApiKey = Deno.env.get('RESEND_API_KEY')
        const fromEmail = Deno.env.get('FROM_EMAIL') || 'Forge Fitness <onboarding@resend.dev>'

        if (!supabaseUrl || !anonKey || !serviceRoleKey) {
            return new Response(
                JSON.stringify({ error: 'Missing Supabase server environment variables.' }),
                { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
        }

        const authHeader = req.headers.get('Authorization')
        if (!authHeader) {
            return new Response(
                JSON.stringify({ error: 'Missing authorization header.' }),
                { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
        }

        // Verify caller is an authenticated owner
        const callerClient = createClient(supabaseUrl, anonKey, {
            global: { headers: { Authorization: authHeader } },
        })
        const { data: { user: caller }, error: callerErr } = await callerClient.auth.getUser()
        if (callerErr || !caller) {
            return new Response(
                JSON.stringify({ error: 'Unauthorized caller.' }),
                { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
        }

        const adminClient = createClient(supabaseUrl, serviceRoleKey)
        const { data: callerProfile } = await adminClient
            .from('profiles')
            .select('role, gym_id')
            .eq('id', caller.id)
            .maybeSingle()

        if (callerProfile?.role !== 'owner' || !callerProfile.gym_id) {
            return new Response(
                JSON.stringify({ error: 'Only gym owners can provision member accounts.' }),
                { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
        }

        // Same rule the database enforces (trial, paid subscription, grace period, exemption)
        const { data: gymActive } = await adminClient.rpc('gym_is_active', { p_gym: callerProfile.gym_id })
        if (gymActive !== true) {
            return new Response(
                JSON.stringify({ error: 'This gym is read-only until its Forge subscription is paid, so new member accounts cannot be created.' }),
                { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
        }

        const { email, name, gymName, tempPassword, loginUrl } = await req.json()
        if (!email || !tempPassword) {
            return new Response(
                JSON.stringify({ error: 'Email and temporary password are required.' }),
                { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
        }

        const { data: createdData, error: createErr } = await adminClient.auth.admin.createUser({
            email: email.trim(),
            password: tempPassword,
            email_confirm: true,
            // The new member joins the caller's gym. app_metadata is settable only server-side, so the
            // sign-up trigger can trust it (a public sign-up cannot forge it).
            app_metadata: { gym_id: callerProfile.gym_id },
            user_metadata: {
                name: name || email.split('@')[0],
                role: 'member',
                gym_name: gymName || 'Forge Fitness Hub',
                must_reset_password: true,
            },
        })

        if (createErr) {
            return new Response(
                JSON.stringify({ error: createErr.message }),
                { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
        }

        let emailSent = false
        let emailError = null

        if (resendApiKey) {
            const safeUrl = escapeHtml(loginUrl || supabaseUrl)
            const safeName = escapeHtml(name || 'Member')
            const safeGym = escapeHtml(gymName || 'Forge Fitness Hub')
            const safeEmail = escapeHtml(email.trim())
            const safePassword = escapeHtml(tempPassword)
            const res = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${resendApiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    from: fromEmail,
                    to: [email.trim()],
                    subject: `Welcome to ${gymName || 'Forge Fitness Hub'} — Your Temporary Login Credentials`,
                    html: `
                        <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #0f0f0f; color: #f5f5f5; border-radius: 12px;">
                            <h2 style="color: #f59e0b; margin-top: 0;">FORGE.</h2>
                            <p>Hi ${safeName},</p>
                            <p>Your membership account for <strong>${safeGym}</strong> has been created.</p>
                            <div style="background: #1a1a1a; border: 1px solid #2a2a2a; border-radius: 8px; padding: 16px; margin: 16px 0;">
                                <p style="margin: 4px 0;"><strong>Login Email:</strong> ${safeEmail}</p>
                                <p style="margin: 4px 0;"><strong>Temporary Password:</strong> <code>${safePassword}</code></p>
                            </div>
                            <p>Please sign in using these credentials. You will be asked to immediately set a new password before accessing your member dashboard.</p>
                            <p style="margin-top: 20px;">
                                <a href="${safeUrl}" style="display: inline-block; padding: 10px 18px; background: #f59e0b; color: #0f0f0f; text-decoration: none; font-weight: 700; border-radius: 8px;">Sign In to Forge</a>
                            </p>
                        </div>
                    `,
                }),
            })
            if (res.ok) {
                emailSent = true
            } else {
                emailError = await res.text()
            }
        } else {
            emailError = 'RESEND_API_KEY is not configured on the Edge Function.'
        }

        return new Response(
            JSON.stringify({
                created: true,
                userId: createdData.user?.id || null,
                emailSent,
                emailError,
            }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
    } catch (err) {
        return new Response(
            JSON.stringify({ error: err?.message || 'Unexpected server error.' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
    }
})
