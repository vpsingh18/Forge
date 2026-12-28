import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Creates a gym and its owner's login. Only the Forge admin (profiles.role = 'admin') may call it. The owner gets
// a temporary password by email and must change it at the first sign-in, like members do.

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

// Typed values go into the email HTML; escape them so they render as text, not markup
const escapeHtml = (value: unknown) =>
    String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL')
        const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
        const resendApiKey = Deno.env.get('RESEND_API_KEY')
        const fromEmail = Deno.env.get('FROM_EMAIL') || 'Forge Fitness <onboarding@resend.dev>'
        if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ error: 'Missing Supabase server environment variables.' }, 500)

        const authHeader = req.headers.get('Authorization')
        if (!authHeader) return json({ error: 'Missing authorization header.' }, 401)
        const callerClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
        const { data: { user: caller }, error: callerErr } = await callerClient.auth.getUser()
        if (callerErr || !caller) return json({ error: 'Unauthorized caller.' }, 401)

        const adminClient = createClient(supabaseUrl, serviceRoleKey)
        const { data: callerProfile } = await adminClient.from('profiles').select('role').eq('id', caller.id).maybeSingle()
        if (callerProfile?.role !== 'admin') return json({ error: 'Only the Forge admin can add a gym.' }, 403)

        const body = await req.json()
        const email = String(body.email || '').trim().toLowerCase()
        const ownerName = String(body.ownerName || '').trim().slice(0, 100)
        const gymName = String(body.gymName || '').trim().slice(0, 100)
        const tempPassword = String(body.tempPassword || '')
        const founding = body.founding === true
        if (!EMAIL_RE.test(email) || !ownerName || !gymName || tempPassword.length < 8) {
            return json({ error: 'Gym name, owner name, a valid email and a temporary password are required.' }, 400)
        }

        const { data: inUse, error: inUseErr } = await callerClient.rpc('emails_in_use', { p_emails: [email] })
        if (inUseErr) return json({ error: `Could not check the email: ${inUseErr.message}` }, 500)
        if ((inUse || []).includes(email)) return json({ error: 'This email is already used by another Forge account.' }, 409)

        // A removed person's old login still holds their email: move it to a placeholder address, as
        // create-member-account does, so the email is really free (their history stays with the old login, unseen)
        const { data: deletedProfile } = await adminClient
            .from('profiles').select('id').eq('email', email).not('deleted_at', 'is', null).maybeSingle()
        if (deletedProfile) {
            const retiredEmail = `forgefitnessapp.team+retired-${deletedProfile.id}@gmail.com`
            const { error: retireErr } = await adminClient.auth.admin.updateUserById(deletedProfile.id, { email: retiredEmail, email_confirm: true })
            const { error: profileErr } = retireErr ? { error: retireErr } : await adminClient.from('profiles').update({ email: retiredEmail }).eq('id', deletedProfile.id)
            if (profileErr) return json({ error: `Could not free this email from a removed account: ${profileErr.message}` }, 500)
        }

        // The sign-up trigger never makes an owner, so this starts as a login without a gym and is promoted below
        const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
            email,
            password: tempPassword,
            email_confirm: true,
            user_metadata: { name: ownerName, gym_name: gymName, must_reset_password: true },
        })
        if (createErr) return json({ error: createErr.message }, 400)

        const { error: gymErr } = await adminClient.rpc('create_gym_for_owner', { p_user: created.user.id, p_gym_name: gymName, p_founding: founding })
        if (gymErr) {
            await adminClient.auth.admin.deleteUser(created.user.id)
            return json({ error: `Could not create the gym: ${gymErr.message}` }, 500)
        }

        let emailSent = false
        let emailError: string | null = null
        if (resendApiKey) {
            const [name, gym, login, password, url] = [ownerName, gymName, email, tempPassword, body.loginUrl || supabaseUrl].map(escapeHtml)
            const res = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    from: fromEmail,
                    to: [email],
                    subject: `${gymName} is ready on Forge`,
                    html: `
<div style="margin:0;padding:32px 12px;background:#0a0a0a;">
  <div style="max-width:560px;margin:0 auto;background:#141414;border:1px solid #2a2a2a;border-radius:16px;padding:32px 28px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#d4d4d4;">
    <div style="font-size:32px;font-weight:800;letter-spacing:6px;color:#f59e0b;text-align:center;margin-bottom:24px;">FORGE.</div>
    <p>Hi ${name},</p>
    <p>Your Forge account for <strong style="color:#ffffff;">${gym}</strong> is ready. Sign in with the details below. You'll be asked to set your own password straight away.</p>
    <p><strong style="color:#ffffff;">Login email:</strong> ${login}<br><strong style="color:#ffffff;">Temporary password:</strong> <span style="font-family:Menlo,Consolas,monospace;color:#f59e0b;">${password}</span></p>
    <p style="text-align:center;margin:28px 0;"><a href="${url}" style="display:inline-block;padding:12px 28px;border-radius:999px;background:#f59e0b;color:#0f0f0f;font-weight:700;text-decoration:none;">Sign in to Forge</a></p>
    <p style="font-size:12px;color:#737373;">If you weren't expecting this email, you can ignore it.</p>
  </div>
</div>`,
                }),
            })
            if (res.ok) emailSent = true
            else emailError = (await res.json().catch(() => null))?.message || `Email service returned ${res.status}`
        } else {
            emailError = 'RESEND_API_KEY is not configured on the Edge Function.'
        }

        return json({ created: true, emailSent, emailError })
    } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'Unexpected error.' }, 500)
    }
})
