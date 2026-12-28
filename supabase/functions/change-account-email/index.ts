import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Changes a member's or trainer's email everywhere it is stored: their login (auth user and its metadata
// copy), their profile and their member/trainer record, so linking by email keeps working. Owner-only, own gym only.
// Steps that already succeeded are undone if a later one fails. Both the old and the new address are
// told about the change. The account itself (and all its data) stays the same.

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const escapeHtml = (value: unknown) =>
    String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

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
            return json({ error: 'Missing Supabase server environment variables.' }, 500)
        }

        const authHeader = req.headers.get('Authorization')
        if (!authHeader) return json({ error: 'Missing authorization header.' }, 401)

        // Caller must be the owner of an active gym
        const callerClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
        const { data: { user: caller }, error: callerErr } = await callerClient.auth.getUser()
        if (callerErr || !caller) return json({ error: 'Unauthorized caller.' }, 401)

        const adminClient = createClient(supabaseUrl, serviceRoleKey)
        const { data: callerProfile } = await adminClient
            .from('profiles').select('role, gym_id').eq('id', caller.id).maybeSingle()
        if (callerProfile?.role !== 'owner' || !callerProfile.gym_id) {
            return json({ error: 'Only gym owners can change a member or trainer email.' }, 403)
        }
        const { data: gymActive } = await adminClient.rpc('gym_is_active', { p_gym: callerProfile.gym_id })
        if (gymActive !== true) {
            return json({ error: 'This gym is read-only until its Forge subscription is paid, so emails cannot be changed.' }, 403)
        }

        const { kind, id, newEmail, gymName } = await req.json()
        const table = kind === 'trainer' ? 'trainers' : kind === 'member' ? 'members' : null
        const cleanEmail = String(newEmail || '').trim().toLowerCase()
        if (!table || !id || !EMAIL_RE.test(cleanEmail)) {
            return json({ error: 'A member or trainer id and a valid new email are required.' }, 400)
        }

        // The record must belong to the caller's gym
        const { data: record } = await adminClient
            .from(table).select('id, name, email, profile_id')
            .eq('id', id).eq('gym_id', callerProfile.gym_id).maybeSingle()
        if (!record) return json({ error: `That ${kind} was not found in your gym.` }, 404)

        const oldEmail = String(record.email || '').trim().toLowerCase()
        if (oldEmail === cleanEmail) return json({ changed: false })

        // Same check the Add/Edit forms use: no other Forge account or record may already use it
        const { data: inUse, error: inUseErr } = await callerClient.rpc('emails_in_use', { p_emails: [cleanEmail] })
        if (inUseErr) return json({ error: `Could not check the new email: ${inUseErr.message}` }, 500)
        if ((inUse || []).includes(cleanEmail)) {
            return json({ error: 'This email is already used by another Forge account.' }, 409)
        }

        // Their login: the linked profile, or (not linked yet) a login with the old email in this gym
        let profileId: string | null = record.profile_id || null
        if (profileId) {
            // Owners can write profile_id on their records, so never trust it alone: it could point at any account
            const { data: linked, error: linkedErr } = await adminClient
                .from('profiles').select('id')
                .eq('id', profileId).eq('gym_id', callerProfile.gym_id).eq('role', kind).maybeSingle()
            if (linkedErr) return json({ error: `Could not check the linked login: ${linkedErr.message}` }, 500)
            if (!linked) return json({ error: `The login linked to this ${kind} does not belong to your gym, so its email cannot be changed.` }, 403)
        } else if (oldEmail) {
            const { data: prof } = await adminClient
                .from('profiles').select('id')
                .eq('gym_id', callerProfile.gym_id).eq('role', kind).is('deleted_at', null)
                .ilike('email', oldEmail).maybeSingle()
            profileId = prof?.id || null
        }

        // A removed person's old login still holds their email: move it to a placeholder address, as
        // create-member-account does, so the email is really free (their history stays with the old login, unseen)
        const { data: deletedProfile } = await adminClient
            .from('profiles').select('id').eq('email', cleanEmail).not('deleted_at', 'is', null).maybeSingle()
        if (deletedProfile) {
            const retiredEmail = `forgefitnessapp.team+retired-${deletedProfile.id}@gmail.com`
            const { error: retireErr } = await adminClient.auth.admin.updateUserById(deletedProfile.id, { email: retiredEmail, email_confirm: true })
            const { error: profileErr } = retireErr ? { error: retireErr } : await adminClient.from('profiles').update({ email: retiredEmail }).eq('id', deletedProfile.id)
            if (profileErr) return json({ error: `Could not free this email from a removed account: ${profileErr.message}` }, 500)
        }

        // 1) login email, plus the copy of it kept in the login's metadata (user_metadata.email)
        let oldMeta: Record<string, unknown> = {}
        if (profileId) {
            const { data: authUser } = await adminClient.auth.admin.getUserById(profileId)
            oldMeta = authUser?.user?.user_metadata || {}
            const { error } = await adminClient.auth.admin.updateUserById(profileId, {
                email: cleanEmail,
                email_confirm: true,
                ...('email' in oldMeta ? { user_metadata: { ...oldMeta, email: cleanEmail } } : {}),
            })
            if (error) return json({ error: `Could not change the login email: ${error.message}` }, 400)
        }
        const undoLogin = async () => {
            if (profileId) await adminClient.auth.admin.updateUserById(profileId, { email: oldEmail, email_confirm: true, user_metadata: oldMeta })
        }

        // 2) profile email
        if (profileId) {
            const { error } = await adminClient.from('profiles').update({ email: cleanEmail }).eq('id', profileId)
            if (error) {
                await undoLogin()
                return json({ error: `Could not update the profile: ${error.message}` }, 500)
            }
        }

        // 3) member/trainer record email
        const { error: recErr } = await adminClient.from(table).update({ email: cleanEmail }).eq('id', id)
        if (recErr) {
            if (profileId) await adminClient.from('profiles').update({ email: oldEmail }).eq('id', profileId)
            await undoLogin()
            return json({ error: `Could not update the ${kind}: ${recErr.message}` }, 500)
        }

        // Tell both addresses (only when there is a login whose email changed). Not fatal if it fails.
        let emailsSent = 0
        let emailError: string | null = null
        if (profileId && resendApiKey) {
            const gym = escapeHtml(gymName || 'your gym')
            const name = escapeHtml(record.name || '')
            const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">
<p>Hi ${name},</p>
<p>The email you use to sign in to Forge at ${gym} was changed by your gym owner.</p>
<p><strong>Old login email:</strong> ${escapeHtml(oldEmail)}<br><strong>New login email:</strong> ${escapeHtml(cleanEmail)}</p>
<p>Your password has not changed. Sign in with the new email from now on.</p>
<p>If you did not expect this, please contact your gym.</p>
</div>`
            for (const to of [cleanEmail, oldEmail]) {
                const res = await fetch('https://api.resend.com/emails', {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ from: fromEmail, to: [to], subject: 'Your Forge login email has changed', html }),
                })
                if (res.ok) emailsSent += 1
                else emailError = (await res.json().catch(() => null))?.message || `Email service returned ${res.status}`
            }
        } else if (profileId) {
            emailError = 'RESEND_API_KEY is not configured on the Edge Function.'
        }

        return json({ changed: true, loginChanged: Boolean(profileId), emailsSent, emailError })
    } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'Unexpected error.' }, 500)
    }
})
