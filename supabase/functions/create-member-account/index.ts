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

        // Fresh start for an email whose account was deleted: retire the old login by moving it to a
        // placeholder address (its history stays attached to it, unseen) so a new login can be created.
        const cleanEmail = email.trim().toLowerCase()
        const { data: deletedProfile } = await adminClient
            .from('profiles')
            .select('id')
            .eq('email', cleanEmail)
            .not('deleted_at', 'is', null)
            .maybeSingle()
        if (deletedProfile) {
            // shortcut: placeholder lives on the Forge team Gmail (Auth rejects test domains); move it to the Forge domain once verified
            const retiredEmail = `forgefitnessapp.team+retired-${deletedProfile.id}@gmail.com`
            const { error: retireErr } = await adminClient.auth.admin.updateUserById(deletedProfile.id, { email: retiredEmail, email_confirm: true })
            if (retireErr) {
                return new Response(
                    JSON.stringify({ error: `Could not free this email from a deleted account: ${retireErr.message}` }),
                    { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                )
            }
            await adminClient.from('profiles').update({ email: retiredEmail }).eq('id', deletedProfile.id)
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
                    // Table layout with inline styles: the form email clients render reliably. Forge dark theme, amber accent.
                    html: `
<div style="margin:0;padding:32px 12px;background:#0a0a0a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e5e5e5;">
    <tr><td style="background:#16120a;background-image:linear-gradient(135deg,#2a1d06 0%,#120e06 55%,#0f0f0f 100%);border:1px solid #2a2a2a;border-radius:16px;padding:44px 24px;text-align:center;">
      <div style="font-size:40px;font-weight:800;letter-spacing:6px;color:#f59e0b;">FORGE.</div>
      <div style="margin-top:10px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#a3a3a3;">${safeGym}</div>
    </td></tr>
    <tr><td style="height:16px;"></td></tr>
    <tr><td style="background:#141414;border:1px solid #2a2a2a;border-radius:16px;padding:32px 28px;font-size:15px;line-height:1.6;">
      <p style="margin:0 0 16px;">Hi ${safeName},</p>
      <p style="margin:0 0 16px;color:#d4d4d4;"><strong style="color:#ffffff;">${safeGym}</strong> has created your Forge member account. Forge is where you'll log workouts, follow your diet plan, book sessions and track your progress.</p>
      <p style="margin:0 0 24px;color:#d4d4d4;">Sign in with the details below. You'll be asked to set your own password straight away.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 28px;"><tr><td style="border-radius:999px;background:#f59e0b;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 28px;font-size:14px;font-weight:700;color:#0f0f0f;text-decoration:none;border-radius:999px;">Sign In to Forge &rarr;</a>
      </td></tr></table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #2a2a2a;border-radius:12px;background:#0f0f0f;">
        <tr>
          <td width="50%" style="padding:18px 16px;text-align:center;vertical-align:top;">
            <div style="font-size:13px;font-weight:700;color:#ffffff;margin-bottom:6px;">Login Email</div>
            <div style="font-size:14px;color:#d4d4d4;word-break:break-all;">${safeEmail}</div>
          </td>
          <td width="50%" style="padding:18px 16px;text-align:center;vertical-align:top;border-left:1px solid #2a2a2a;">
            <div style="font-size:13px;font-weight:700;color:#ffffff;margin-bottom:6px;">Temporary Password</div>
            <div style="font-size:15px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;color:#f59e0b;letter-spacing:1px;">${safePassword}</div>
          </td>
        </tr>
      </table>
      <p style="margin:28px 0 0;color:#d4d4d4;">See you at the gym,</p>
      <p style="margin:8px 0 0;color:#ffffff;font-weight:600;">The ${safeGym} team</p>
    </td></tr>
    <tr><td style="padding:24px 16px 0;text-align:center;font-size:12px;line-height:1.6;color:#737373;">
      This email was sent to <span style="color:#a3a3a3;">${safeEmail}</span> because ${safeGym} created a Forge account for you.<br>
      If you weren't expecting it, you can ignore this email.<br>
      <span style="color:#f59e0b;font-weight:700;letter-spacing:2px;">FORGE.</span> &middot; Gym management
    </td></tr>
  </table>
</div>`,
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
