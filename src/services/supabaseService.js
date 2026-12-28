import { createClient } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { DEFAULT_GYM_SETTINGS, isMinor, isUuid, computeMemberStatus, todayISO, toISODate } from '../utils/helpers'
import { clearOldTicks } from '../utils/goals'
import { LEGAL_VERSION, REQUIRED_CONSENTS } from '../data/legal'
import {
    getLocalMemberAccounts,
    saveLocalMemberAccount,
    removeLocalMemberAccount,
    markAccountDeletedLocally,
    unmarkAccountDeletedLocally,
} from '../utils/localAccounts'

export function generateTemporaryPassword() {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
    const lower = 'abcdefghijkmnopqrstuvwxyz'
    const digits = '23456789'
    const symbols = '!@#$%'
    const pick = (pool) => pool[Math.floor(Math.random() * pool.length)]
    const all = upper + lower + digits + symbols
    // Drawn again until every kind of character is in it; crypto, because Math.random can be predicted
    let password
    do password = Array.from(crypto.getRandomValues(new Uint32Array(10)), n => all[n % all.length]).join('')
    while (![upper, lower, digits, symbols].every(pool => [...password].some(c => pool.includes(c))))
    return password
}

export async function provisionMemberAccount({ email, name, gymName = 'Forge Fitness Hub' }) {
    const cleanEmail = email.trim()
    const tempPassword = generateTemporaryPassword()
    const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : ''

    if (!isSupabaseConfigured || !supabase) {
        saveLocalMemberAccount(cleanEmail, {
            id: `member-${cleanEmail.toLowerCase()}`,
            pass: tempPassword,
            role: 'member',
            name: name?.trim() || cleanEmail.split('@')[0],
            mustResetPassword: true,
        })
        return {
            created: true,
            emailSent: false,
            tempPassword,
            email: cleanEmail,
            warning: 'Demo mode active: account saved locally. Use the email button or copy credentials to share.',
        }
    }

    // 1. Try Edge Function (creates confirmed user + sends email via Resend)
    let functionError = 'unknown error'
    try {
        const { data, error } = await supabase.functions.invoke('create-member-account', {
            body: {
                email: cleanEmail,
                name: name?.trim() || cleanEmail.split('@')[0],
                gymName,
                tempPassword,
                loginUrl,
            },
        })
        if (!error && data?.created) {
            return {
                created: true,
                emailSent: Boolean(data.emailSent),
                tempPassword,
                email: cleanEmail,
                warning: data.emailSent ? null : (data.emailError || 'Account created, but automated email delivery is not configured.'),
            }
        }
        // FunctionsHttpError carries the function's Response; its JSON body has the real reason
        const body = await error?.context?.json?.().catch(() => null)
        functionError = body?.error || error?.message || functionError
        // The function answered and refused (read-only gym, not an owner, email taken): don't bypass it with the fallback
        if (error?.name === 'FunctionsHttpError') {
            return { created: false, emailSent: false, tempPassword, email: cleanEmail, warning: functionError }
        }
    } catch (err) {
        functionError = err?.message || functionError
    }
    // Fallback only when the function could not be reached; tell the owner why automatic email failed

    // 2. Fallback: non-persisting client signUp so the Owner's active session is preserved
    try {
        const isolatedClient = createClient(
            import.meta.env.VITE_SUPABASE_URL,
            import.meta.env.VITE_SUPABASE_ANON_KEY,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                    detectSessionInUrl: false,
                },
            }
        )
        const { data, error } = await isolatedClient.auth.signUp({
            email: cleanEmail,
            password: tempPassword,
            options: {
                emailRedirectTo: loginUrl || undefined,
                data: {
                    name: name?.trim() || cleanEmail.split('@')[0],
                    role: 'member',
                    gym_name: gymName,
                    must_reset_password: true,
                },
            },
        })
        if (error) {
            return {
                created: false,
                emailSent: false,
                tempPassword,
                email: cleanEmail,
                warning: error.message,
            }
        }
        // Supabase returns a placeholder user with no identities (and no error) when the email is already registered
        if (data?.user && data.user.identities?.length === 0) {
            return {
                created: false,
                emailSent: false,
                tempPassword,
                email: cleanEmail,
                warning: 'A Forge login already exists for this email, so no new account or temporary password was created.',
            }
        }
        return {
            created: Boolean(data?.user),
            emailSent: false,
            tempPassword,
            email: cleanEmail,
            warning: `Automatic email unavailable (${functionError}). Member login account created; share the temporary password manually.`,
        }
    } catch (err) {
        return {
            created: false,
            emailSent: false,
            tempPassword,
            email: cleanEmail,
            warning: err?.message || 'Failed to auto-create member login account.',
        }
    }
}

// Change a member's/trainer's email on their login, profile and record together (server-side, owner only),
// so the login and the record never disagree. Returns { ok, emailsSent, emailError } or { ok: false, error }.
export async function changeAccountEmail({ kind, id, oldEmail, newEmail, gymName }) {
    const cleanEmail = (newEmail || '').trim().toLowerCase()
    if (!isSupabaseConfigured || !supabase) {
        // Demo mode: move the locally saved demo login to the new email
        const oldKey = (oldEmail || '').trim().toLowerCase()
        const account = getLocalMemberAccounts()[oldKey]
        if (account) {
            saveLocalMemberAccount(cleanEmail, account)
            removeLocalMemberAccount(oldKey)
        }
        return { ok: true, emailsSent: 0, emailError: null }
    }
    if (!isUuid(id)) return { ok: false, error: 'This record has not been saved yet. Try again in a moment.' }
    try {
        const { data, error } = await supabase.functions.invoke('change-account-email', {
            body: { kind, id, newEmail: cleanEmail, gymName },
        })
        if (!error) return { ok: true, emailsSent: data?.emailsSent ?? 0, emailError: data?.emailError ?? null, loginChanged: Boolean(data?.loginChanged) }
        // FunctionsHttpError carries the function's Response; its JSON body has the real reason
        const body = await error?.context?.json?.().catch(() => null)
        return { ok: false, error: body?.error || error.message || 'Could not change the email.' }
    } catch (err) {
        return { ok: false, error: err?.message || 'Could not change the email.' }
    }
}

// ── Forge admin (profiles.role = 'admin') ─────────────────────────────────────

const functionErrorText = async error => (await error?.context?.json?.().catch(() => null))?.error || error?.message

export async function fetchAllGyms() {
    const { data, error } = await supabase.rpc('admin_list_gyms')
    return { gyms: data || [], error: error?.message || null }
}

export async function updateGym({ id, founding, memberLimit }) {
    const { error } = await supabase.rpc('admin_update_gym', { p_gym: id, p_founding: founding, p_member_limit: memberLimit })
    return { error: error?.message || null }
}

// Creates the gym and its owner's login server-side. Returns { tempPassword, emailSent, emailError } or { error }.
export async function createGymAccount({ email, ownerName, gymName, founding }) {
    const tempPassword = generateTemporaryPassword()
    const { data, error } = await supabase.functions.invoke('create-gym-account', {
        body: { email, ownerName, gymName, founding, tempPassword, loginUrl: `${window.location.origin}/login` },
    })
    if (error || !data?.created) return { error: await functionErrorText(error) || 'Could not add the gym.' }
    return { tempPassword, emailSent: data.emailSent, emailError: data.emailError }
}

// ── Row Mappers (DB snake_case <-> App camelCase) ─────────────────────────────

export function fromDbMember(row) {
    return {
        id: row.id,
        profileId: row.profile_id || null,
        trainerId: row.trainer_id || null,
        name: row.name,
        email: row.email,
        phone: row.phone || '',
        age: row.age ?? null,
        dob: row.dob || '',
        gender: row.gender || '',
        weight: row.weight != null ? Number(row.weight) : null,
        height: row.height ? Number(row.height) : null,
        bmi: row.bmi != null ? Number(row.bmi) : undefined,
        bodyFat: row.body_fat != null ? Number(row.body_fat) : undefined,
        fatFreeWeight: row.fat_free_weight != null ? Number(row.fat_free_weight) : undefined,
        visceralFat: row.visceral_fat != null ? Number(row.visceral_fat) : undefined,
        muscleMass: row.muscle_mass != null ? Number(row.muscle_mass) : undefined,
        boneMass: row.bone_mass != null ? Number(row.bone_mass) : undefined,
        bodyWater: row.body_water != null ? Number(row.body_water) : undefined,
        goal: row.goal || 'General Fitness',
        membershipType: row.membership_type || 'regular',
        planId: row.plan_id || '',
        planPrice: row.plan_price != null ? Number(row.plan_price) : null, // agreed when joining or renewing
        discount: Number(row.discount ?? 0),
        assignedProgramId: row.assigned_program_id || null,
        status: computeMemberStatus(row.expiry_date, row.status || 'active'),
        joinDate: row.join_date || '',
        expiryDate: row.expiry_date || '',
        createdAt: row.created_at || '',
        originalJoinDate: row.original_join_date || '', // when they first joined the gym, if before Forge
        imported: Boolean(row.imported),
        photosAllowed: row.photos_allowed ?? null, // null: not asked yet. Saved only by setPhotosAllowed
        amountPaid: Number(row.amount_paid ?? 0),
        streak: row.streak ?? 0,
        totalWorkouts: row.total_workouts ?? 0,
        points: row.points ?? 0, // balance from before monthly points; part of the lifetime total only
        hideFromLeaderboard: Boolean(row.hide_from_leaderboard),
        badges: row.badges || [],
        checkinSecret: row.checkin_secret || null, // read-only: never sent back in toDbMember
        avatar: null,
    }
}

export function toDbMember(m) {
    const row = {
        name: m.name,
        email: m.email,
        phone: m.phone || null,
        age: m.age ? Number(m.age) : null,
        dob: m.dob || null,
        gender: m.gender || null,
        weight: m.weight ? Number(m.weight) : null,
        height: m.height ? Number(m.height) : null,
        bmi: m.bmi != null ? Number(m.bmi) : null,
        body_fat: m.bodyFat != null ? Number(m.bodyFat) : null,
        fat_free_weight: m.fatFreeWeight != null ? Number(m.fatFreeWeight) : null,
        visceral_fat: m.visceralFat != null ? Number(m.visceralFat) : null,
        muscle_mass: m.muscleMass != null ? Number(m.muscleMass) : null,
        bone_mass: m.boneMass != null ? Number(m.boneMass) : null,
        body_water: m.bodyWater != null ? Number(m.bodyWater) : null,
        goal: m.goal || 'General Fitness',
        membership_type: m.membershipType || 'regular',
        plan_id: m.planId || null,
        plan_price: m.planPrice ?? null,
        discount: Number(m.discount ?? 0),
        assigned_program_id: isUuid(m.assignedProgramId) ? m.assignedProgramId : null,
        trainer_id: isUuid(m.trainerId) ? m.trainerId : null,
        status: computeMemberStatus(m.expiryDate, m.status || 'active'),
        join_date: m.joinDate || todayISO(),
        original_join_date: m.originalJoinDate || null,
        imported: Boolean(m.imported),
        expiry_date: m.expiryDate || null,
        amount_paid: Number(m.amountPaid ?? 0),
        streak: Number(m.streak ?? 0),
        total_workouts: Number(m.totalWorkouts ?? 0),
        points: Number(m.points ?? 0),
        badges: m.badges || [],
    }
    if (isUuid(m.id)) row.id = m.id
    return row
}

// Only the fields that were changed
function memberPatch(payload) {
    const patch = {}
    if (payload.name !== undefined) patch.name = payload.name
    if (payload.email !== undefined) patch.email = payload.email
    if (payload.phone !== undefined) patch.phone = payload.phone
    if (payload.age !== undefined) patch.age = Number(payload.age) || null
    if (payload.dob !== undefined) patch.dob = payload.dob || null
    if (payload.gender !== undefined) patch.gender = payload.gender || null
    if (payload.weight !== undefined) patch.weight = Number(payload.weight)
    if (payload.height !== undefined) patch.height = Number(payload.height) || null
    if (payload.bmi !== undefined) patch.bmi = payload.bmi != null ? Number(payload.bmi) : null
    if (payload.bodyFat !== undefined) patch.body_fat = payload.bodyFat != null ? Number(payload.bodyFat) : null
    if (payload.fatFreeWeight !== undefined) patch.fat_free_weight = payload.fatFreeWeight != null ? Number(payload.fatFreeWeight) : null
    if (payload.visceralFat !== undefined) patch.visceral_fat = payload.visceralFat != null ? Number(payload.visceralFat) : null
    if (payload.muscleMass !== undefined) patch.muscle_mass = payload.muscleMass != null ? Number(payload.muscleMass) : null
    if (payload.boneMass !== undefined) patch.bone_mass = payload.boneMass != null ? Number(payload.boneMass) : null
    if (payload.bodyWater !== undefined) patch.body_water = payload.bodyWater != null ? Number(payload.bodyWater) : null
    if (payload.goal !== undefined) patch.goal = payload.goal
    if (payload.membershipType !== undefined) patch.membership_type = payload.membershipType
    if (payload.planId !== undefined) patch.plan_id = payload.planId || null
    if (payload.planPrice !== undefined) patch.plan_price = payload.planPrice
    if (payload.discount !== undefined) patch.discount = Number(payload.discount ?? 0)
    if (payload.assignedProgramId !== undefined) patch.assigned_program_id = isUuid(payload.assignedProgramId) ? payload.assignedProgramId : null
    if (payload.trainerId !== undefined) patch.trainer_id = isUuid(payload.trainerId) ? payload.trainerId : null
    if (payload.expiryDate !== undefined) {
        patch.expiry_date = payload.expiryDate
        patch.status = computeMemberStatus(payload.expiryDate, payload.status)
    } else if (payload.status !== undefined) {
        patch.status = payload.status
    }
    if (payload.joinDate !== undefined) patch.join_date = payload.joinDate
    if (payload.originalJoinDate !== undefined) patch.original_join_date = payload.originalJoinDate || null
    if (payload.amountPaid !== undefined) patch.amount_paid = Number(payload.amountPaid)
    if (payload.hideFromLeaderboard !== undefined) patch.hide_from_leaderboard = payload.hideFromLeaderboard
    if (payload.totalWorkouts !== undefined) patch.total_workouts = Number(payload.totalWorkouts)
    if (payload.badges !== undefined) patch.badges = payload.badges
    return patch
}

function toDbPayment(payment, createdBy) {
    return {
        ...(isUuid(payment.id) ? { id: payment.id } : {}),
        member_id: payment.memberId,
        member_name: payment.memberName || null,
        amount: Number(payment.amount),
        method: payment.method || null,
        discount: Number(payment.discount) || 0,
        paid_at: payment.paidAt,
        created_by: isUuid(createdBy) ? createdBy : null,
    }
}

function toDbRenewal(renewal, createdBy) {
    return {
        ...(isUuid(renewal.id) ? { id: renewal.id } : {}),
        member_id: renewal.memberId,
        previous_expiry: renewal.previousExpiry,
        new_expiry: renewal.newExpiry || null,
        previous_plan_id: renewal.previousPlanId || null,
        new_plan_id: renewal.newPlanId || null,
        kind: renewal.kind,
        plan_change: renewal.planChange,
        renewed_at: renewal.renewedAt,
        created_by: isUuid(createdBy) ? createdBy : null,
    }
}

export function fromDbTrainer(row) {
    return {
        id: row.id,
        profileId: row.profile_id || null,
        name: row.name,
        email: row.email,
        phone: row.phone || '',
        specialization: row.specialization || 'General Conditioning',
        experience: row.experience ?? 0,
        // trainers.rating is only a 4.8 default, not real data; "—" until members rate
        rating: null,
        ratingCount: 0,
        clientCount: 0,
        activeClients: [],
        certifications: row.certifications || [],
        status: row.status || 'active',
        joinDate: row.join_date || '',
        sessionsThisMonth: row.sessions_this_month ?? 0,
        avatar: null,
    }
}

export function toDbTrainer(t) {
    const row = {
        name: t.name,
        email: t.email,
        phone: t.phone || null,
        specialization: t.specialization || 'General Conditioning',
        experience: Number(t.experience ?? 0),
        certifications: t.certifications || [],
        status: t.status || 'active',
        join_date: t.joinDate || todayISO(),
        sessions_this_month: Number(t.sessionsThisMonth ?? 0),
    }
    if (isUuid(t.id)) row.id = t.id
    return row
}

export function fromDbDiet(row) {
    return {
        id: row.id,
        memberId: row.member_id,
        trainerId: row.trainer_id,
        targetCalories: row.target_calories,
        targetProtein: row.target_protein,
        targetCarbs: row.target_carbs,
        targetFat: row.target_fat,
        meals: row.meals || [],
        createdAt: row.created_at ? toISODate(new Date(row.created_at)) : '',
    }
}

export function fromDbSession(row) {
    return {
        id: row.id,
        trainerId: row.trainer_id,
        memberId: row.member_id,
        clientName: row.client_name,
        date: row.date,
        timeFrom: row.time_from,
        timeTo: row.time_to || '',
        notes: row.notes || '',
        status: row.status,
        checkIn: row.check_in || '',
        checkOut: row.check_out || '',
    }
}

export function fromDbClientAttendance(row) {
    return {
        id: row.id,
        memberId: row.member_id,
        memberName: row.member_name,
        date: row.date,
        time: row.time,
        markedBy: row.marked_by,
    }
}

export function fromDbWorkout(w) {
    return {
        id: w.id,
        memberId: w.member_id,
        trainerId: w.trainer_id,
        programId: w.program_id || null,
        programName: w.program_name || null,
        name: w.name,
        day: w.day,
        exercises: w.exercises || [],
        createdAt: w.created_at ? toISODate(new Date(w.created_at)) : '',
        archivedAt: w.archived_at || null,
    }
}

export function fromDbTrainerAttendance(row) {
    return {
        id: row.id,
        trainerId: row.trainer_id,
        date: row.date,
        clockIn: row.check_in || null,
        clockOut: row.check_out || null,
        checkIn: row.check_in || null,
        checkOut: row.check_out || null,
        status: row.status,
    }
}

export function fromDbNotification(row) {
    return {
        id: row.id,
        title: row.title,
        message: row.message,
        audience: row.audience,
        channel: row.channel,
        recipientCount: row.recipient_count,
        memberId: row.member_id || null,
        sentAt: row.sent_at
            ? new Date(row.sent_at).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
            : '',
    }
}

export function fromDbMessage(row) {
    return {
        id: row.id,
        senderId: row.sender_id,
        receiverId: row.receiver_id,
        content: row.content,
        sentAt: row.sent_at ? toISODate(new Date(row.sent_at)) : '',
        createdAt: row.sent_at || '',
    }
}

export function fromDbPayment(row) {
    return {
        id: row.id,
        memberId: row.member_id,
        memberName: row.member_name || '',
        amount: Number(row.amount ?? 0),
        method: row.method || '',
        discount: Number(row.discount ?? 0),
        paidAt: row.paid_at,
    }
}

export function fromDbRenewal(row) {
    return {
        id: row.id,
        memberId: row.member_id,
        previousExpiry: row.previous_expiry,
        newExpiry: row.new_expiry || '',
        previousPlanId: row.previous_plan_id || '',
        newPlanId: row.new_plan_id || '',
        kind: row.kind,
        planChange: row.plan_change || 'none',
        renewedAt: row.renewed_at,
    }
}

export function fromDbGymSettings(row) {
    if (!row) return DEFAULT_GYM_SETTINGS
    return {
        id: row.id,
        ownerId: row.owner_id,
        gymName: row.gym_name || DEFAULT_GYM_SETTINGS.gymName,
        currency: row.currency || DEFAULT_GYM_SETTINGS.currency,
        logoUrl: row.logo_url || '',
        theme: row.theme || DEFAULT_GYM_SETTINGS.theme,
        gstRegistered: Boolean(row.gst_registered),
        gstRate: row.gst_rate == null ? '' : String(Number(row.gst_rate)),
        pricesIncludeGst: row.prices_include_gst ?? true,
        tiers: Array.isArray(row.tiers) && row.tiers.length ? row.tiers : DEFAULT_GYM_SETTINGS.tiers,
    }
}

// ── Link Role Record (Owner pre-created -> Self-registered sync) ──────────────

export async function linkOwnRoleRecord() {
    if (!isSupabaseConfigured || !supabase) return
    const { error } = await supabase.rpc('link_own_role_record')
    if (error) throw error
}

export async function checkOwnRoleRecordExists(role, authUserId) {
    if (!isSupabaseConfigured || !supabase || !authUserId) {
        return { exists: true, error: null }
    }
    if (role !== 'member' && role !== 'trainer') {
        return { exists: true, error: null }
    }
    const table = role === 'trainer' ? 'trainers' : 'members'
    const { data, error } = await supabase
        .from(table)
        .select('id')
        .eq('profile_id', authUserId)
        .maybeSingle()
    if (error) return { exists: true, error }
    return { exists: Boolean(data?.id), error: null }
}

// The signed-in member's own record and what still blocks them from using the app:
// 'dob' (date of birth missing) or 'parent' (under 18, and the gym hasn't recorded a parent's consent).
export async function fetchMemberAccess(authUserId, gymReadOnly) {
    const { data, error } = await supabase.from('members')
        .select('id, dob, parental_consents(photos_allowed)').eq('profile_id', authUserId).maybeSingle()
    if (error || !data) return {} // can't check: don't lock people out, it is checked again at the next sign-in
    // One row per member at most, so it comes as an object (or an array on older API versions)
    const consent = [data.parental_consents].flat()[0]
    const minor = isMinor(data.dob)
    return {
        memberId: data.id,
        photosNeedParent: minor && !consent?.photos_allowed,
        // a read-only gym can't save a date of birth
        blockedBy: !data.dob ? (gymReadOnly ? null : 'dob') : minor && !consent ? 'parent' : null,
    }
}

// Documents this user still has to accept
export async function fetchPendingConsents(role, authUserId) {
    const required = REQUIRED_CONSENTS[role] || []
    if (required.length === 0) return []
    const { data, error } = await supabase.from('consents').select('document')
        .eq('profile_id', authUserId).eq('version', LEGAL_VERSION)
    if (error) return [] // can't check: don't lock people out, they are asked at the next sign-in
    return required.filter(doc => !data.some(c => c.document === doc))
}

export async function recordConsents(documents) {
    // The database fills in who and when
    const { error } = await supabase.from('consents').upsert(
        documents.map(document => ({ document, version: LEGAL_VERSION })),
        { onConflict: 'profile_id,document,version', ignoreDuplicates: true },
    )
    return { error }
}

// ── Fetch All Initial / Synced Data ───────────────────────────────────────────

// Supabase returns at most 1,000 rows per request, so tables that keep growing are read page by page.
// shortcut: stops at the newest 10,000 rows and reloads them on every sync, move reports to SQL when a gym nears that.
const PAGE_SIZE = 1000
async function fetchPages(buildQuery, maxPages = 10) {
    const data = []
    for (let page = 0; page < maxPages; page++) {
        // id breaks ties so no row is repeated or skipped between pages
        const res = await buildQuery().order('id').range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)
        if (res.error) return res
        data.push(...res.data)
        if (res.data.length < PAGE_SIZE) break
    }
    return { data, error: null }
}

// For lists the app keeps oldest first: loads the newest rows first, so the page limit only ever drops old ones
const fetchNewestPages = buildQuery => fetchPages(buildQuery).then(r => ({ ...r, data: r.data?.reverse() }))

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

// Throws if any table can't be read: a failed request must never look like a gym without rows.
// Leaderboards, rating averages and own points are extras, so without them the rest still loads.
export async function fetchAllData() {
    if (!isSupabaseConfigured || !supabase) return null

    const [
        membersRes,
        trainersRes,
        workoutsRes,
        dietsRes,
        programsRes,
        progressRes,
        photosRes,
        sessionsRes,
        trainerAttRes,
        clientAttRes,
        notifsRes,
        msgsRes,
        settingsRes,
        leaderboardsRes,
        paymentsRes,
        ratingAvgRes,
        ratingsRes,
        renewalsRes,
        challengesRes,
        participantsRes,
        workoutLogsRes,
        gymRes,
        leadsRes,
        myPointsRes,
        weeklyGoalsRes,
        remindersRes,
        parentConsentsRes,
    ] = await Promise.all([
        fetchPages(() => supabase.from('members').select('*').order('created_at', { ascending: true })),
        supabase.from('trainers').select('*').order('created_at', { ascending: true }),
        // Current workouts before archived ones, so old programs never push out a current one
        fetchNewestPages(() => supabase.from('workouts').select('*').order('archived_at', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false })),
        supabase.from('diets').select('*'),
        supabase.from('programs').select('*').order('created_at', { ascending: true }),
        fetchNewestPages(() => supabase.from('progress_logs').select('*').order('date', { ascending: false }).order('created_at', { ascending: false })),
        // Details only: the images are large, so the photo pages load them (usePhotoImages)
        fetchNewestPages(() => supabase.from('progress_photos').select('id, member_id, caption, taken_at, created_at').order('created_at', { ascending: false })),
        fetchNewestPages(() => supabase.from('sessions').select('*').order('date', { ascending: false })),
        supabase.from('trainer_attendance').select('*').order('date', { ascending: false }),
        fetchPages(() => supabase.from('client_attendance').select('*').order('date', { ascending: false })),
        supabase.from('notifications').select('*').order('sent_at', { ascending: false }),
        fetchNewestPages(() => supabase.from('messages').select('*').order('sent_at', { ascending: false })),
        supabase.from('gym_settings').select('*').limit(1),
        supabase.rpc('get_leaderboards').then(r => ({ data: r.data }), () => ({ data: null })),
        fetchPages(() => supabase.from('payments').select('*').order('paid_at', { ascending: false })),
        supabase.rpc('get_trainer_ratings').then(r => ({ data: r.data }), () => ({ data: null })),
        supabase.from('trainer_ratings').select('*').order('updated_at', { ascending: false }),
        fetchPages(() => supabase.from('membership_renewals').select('*').order('renewed_at', { ascending: false })),
        supabase.from('challenges').select('*').order('start_date', { ascending: false }),
        fetchPages(() => supabase.from('challenge_participants').select('*')),
        fetchPages(() => supabase.from('workout_logs').select('*').order('completed_at', { ascending: false })),
        supabase.from('gyms').select('name, member_limit').limit(1),
        supabase.from('leads').select('*').order('created_at', { ascending: false }),
        supabase.rpc('get_my_points').then(r => ({ data: r.data }), () => ({ data: null })),
        supabase.from('weekly_goals').select('member_id, week_start, goal'),
        fetchPages(() => supabase.from('renewal_reminders').select('*').order('sent_at', { ascending: false })),
        supabase.from('parental_consents').select('member_id, parent_name, parent_phone, photos_allowed, confirmed_at'),
    ]).then(results => {
        const failed = results.find(r => r.error)
        if (failed) throw failed.error
        return results
    })

    const members = (membersRes.data || []).map(fromDbMember)
    const ratingAvgs = new Map((ratingAvgRes.data || []).map(r => [r.trainer_id, r]))
    const trainers = (trainersRes.data || []).map(fromDbTrainer).map(t => {
        const assigned = members.filter(m => m.trainerId === t.id)
        const avg = ratingAvgs.get(t.id)
        return {
            ...t, clientCount: assigned.length, activeClients: assigned.map(m => m.id),
            ...(avg ? { rating: Number(avg.avg_rating), ratingCount: avg.rating_count } : {}),
        }
    })

    // Group progress_logs by memberId to match AppContext shape
    const progressMap = new Map()
    for (const row of progressRes.data || []) {
        const log = {
            id: row.id,
            date: row.date,
            weight: row.weight != null ? Number(row.weight) : null,
            bmi: row.bmi != null ? Number(row.bmi) : null,
            bodyFat: row.body_fat != null ? Number(row.body_fat) : null,
            fatFreeWeight: row.fat_free_weight != null ? Number(row.fat_free_weight) : null,
            visceralFat: row.visceral_fat,
            muscleMass: row.muscle_mass != null ? Number(row.muscle_mass) : null,
            boneMass: row.bone_mass != null ? Number(row.bone_mass) : null,
            bodyWater: row.body_water != null ? Number(row.body_water) : null,
            age: row.metabolic_age,
        }
        if (!progressMap.has(row.member_id)) progressMap.set(row.member_id, [])
        progressMap.get(row.member_id).push(log)
    }
    const progressLogs = Array.from(progressMap.entries()).map(([memberId, logs]) => ({ memberId, logs }))

    // Group progress_photos by memberId
    const progressPhotos = {}
    for (const row of photosRes.data || []) {
        if (!progressPhotos[row.member_id]) progressPhotos[row.member_id] = []
        progressPhotos[row.member_id].push({
            id: row.id,
            memberId: row.member_id,
            caption: row.caption || '',
            date: row.taken_at || (row.created_at ? toISODate(new Date(row.created_at)) : ''),
        })
    }

    // Rows come ranked per board: the listed members plus the caller's own row (rank null in the bottom half)
    const leaderboards = (leaderboardsRes?.data || []).map(r => ({
        board: r.board,
        memberId: r.member_id,
        isMe: r.is_me,
        name: r.name,
        score: r.score,
        activeDays: r.active_days,
        badges: r.badges || [],
        rank: r.rank,
        total: r.total,
        pointsToNext: r.points_to_next,
    }))
    const myPoints = myPointsRes?.data?.[0]

    // A program's workouts are saved together with the same time, so put them in weekday order
    const workouts = (workoutsRes.data || []).sort((a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day))

    return {
        members,
        trainers,
        // Archived workouts (replaced by a newer program) are history and keep their ticks; everything else is current
        workouts: workouts.filter(w => !w.archived_at).map(fromDbWorkout)
            .map(w => ({ ...w, exercises: clearOldTicks(w.exercises) })),
        workoutHistory: workouts.filter(w => w.archived_at).map(fromDbWorkout),
        diets: (dietsRes.data || []).map(fromDbDiet),
        programs: (programsRes.data || []).map(p => ({
            ...p,
            createdAt: p.created_at ? toISODate(new Date(p.created_at)) : '',
            createdBy: p.created_by || null,
            days: p.days || [],
        })),
        progressLogs,
        progressPhotos,
        sessions: (sessionsRes.data || []).map(fromDbSession),
        trainerAttendance: (trainerAttRes.data || []).map(fromDbTrainerAttendance),
        clientAttendance: (clientAttRes.data || []).map(fromDbClientAttendance),
        notifications: (notifsRes.data || []).map(fromDbNotification),
        messages: (msgsRes.data || []).map(fromDbMessage),
        // A new gym has no settings row until the owner saves Settings: show its own name, not the default
        settings: settingsRes.data?.[0]
            ? fromDbGymSettings(settingsRes.data[0])
            : { ...DEFAULT_GYM_SETTINGS, gymName: gymRes.data?.[0]?.name || DEFAULT_GYM_SETTINGS.gymName },
        leaderboards,
        // Only a member has their own points; null for owners and trainers
        myPoints: myPoints ? { month: myPoints.month_points, lifetime: myPoints.lifetime_points } : null,
        weeklyGoals: (weeklyGoalsRes.data || []).map(r => ({ memberId: r.member_id, weekStart: r.week_start, goal: r.goal })),
        renewalReminders: (remindersRes.data || []).map(r => ({ id: r.id, memberId: r.member_id, sentAt: r.sent_at })), // owner only (RLS)
        // Owner gets the gym's, a member only their own (RLS)
        parentalConsents: (parentConsentsRes.data || []).map(r => ({
            memberId: r.member_id, parentName: r.parent_name, parentPhone: r.parent_phone, photosAllowed: r.photos_allowed, confirmedAt: r.confirmed_at,
        })),
        memberLimit: gymRes.data?.[0]?.member_limit ?? null,
        payments: (paymentsRes.data || []).map(fromDbPayment),
        // Owner gets every rating, a member only their own, a trainer none (RLS)
        trainerRatings: (ratingsRes.data || []).map(fromDbTrainerRating),
        renewals: (renewalsRes.data || []).map(fromDbRenewal),
        challenges: (challengesRes.data || []).map(fromDbChallenge),
        challengeParticipants: (participantsRes.data || []).map(fromDbChallengeParticipant),
        // Owner gets every log, a member only their own (RLS)
        workoutLogs: (workoutLogsRes.data || []).map(fromDbWorkoutLog),
        // Owner and trainers get every lead of the gym, members none (RLS)
        leads: (leadsRes.data || []).map(fromDbLead),
    }
}

// { [photoId]: image url } for the given photos the signed-in user may see (RLS)
export async function fetchPhotoImages(ids) {
    if (!isSupabaseConfigured || !supabase) return {}
    const { data, error } = await supabase.from('progress_photos').select('id, photo_url').in('id', ids)
    if (error) throw error
    return Object.fromEntries(data.map(r => [r.id, r.photo_url]))
}

export function fromDbLead(row) {
    return {
        id: row.id,
        name: row.name,
        phone: row.phone,
        email: row.email || '',
        source: row.source,
        referredBy: row.referred_by || null,
        goal: row.goal || '',
        status: row.status,
        nextFollowUp: row.next_follow_up || '',
        lastContactedAt: row.last_contacted_at || null,
        trialDate: row.trial_date || '',
        trialTrainerId: row.trial_trainer_id || null,
        notes: row.notes || '',
        lostReason: row.lost_reason || null,
        archivedAt: row.archived_at || null,
        convertedMemberId: row.converted_member_id || null,
        convertedAt: row.converted_at || null,
        createdAt: row.created_at,
    }
}

// Copies only the fields present, so it serves both a new lead and a patch
function toDbLead(l) {
    const row = {}
    if (l.name !== undefined) row.name = l.name
    if (l.phone !== undefined) row.phone = l.phone
    if (l.email !== undefined) row.email = l.email || null
    if (l.source !== undefined) row.source = l.source
    if (l.referredBy !== undefined) row.referred_by = isUuid(l.referredBy) ? l.referredBy : null
    if (l.goal !== undefined) row.goal = l.goal || null
    if (l.status !== undefined) row.status = l.status
    if (l.nextFollowUp !== undefined) row.next_follow_up = l.nextFollowUp || null
    if (l.lastContactedAt !== undefined) row.last_contacted_at = l.lastContactedAt
    if (l.trialDate !== undefined) row.trial_date = l.trialDate || null
    if (l.trialTrainerId !== undefined) row.trial_trainer_id = isUuid(l.trialTrainerId) ? l.trialTrainerId : null
    if (l.notes !== undefined) row.notes = l.notes || null
    if (l.lostReason !== undefined) row.lost_reason = l.lostReason
    if (l.archivedAt !== undefined) row.archived_at = l.archivedAt
    if (l.convertedMemberId !== undefined) row.converted_member_id = isUuid(l.convertedMemberId) ? l.convertedMemberId : null
    if (l.convertedAt !== undefined) row.converted_at = l.convertedAt
    return row
}

export function fromDbChallenge(row) {
    return {
        id: row.id,
        title: row.title,
        description: row.description || '',
        metric: row.metric,
        target: row.target,
        targetSilver: row.target_silver,
        targetGold: row.target_gold,
        personalIncrease: row.personal_increase,
        rewardPoints: row.reward_points ?? 0,
        silverPoints: row.silver_points ?? 0,
        goldPoints: row.gold_points ?? 0,
        badge: row.badge || '',
        startDate: row.start_date,
        endDate: row.end_date,
        archivedAt: row.archived_at || null,
    }
}

export function fromDbChallengeParticipant(row) {
    return {
        id: row.id,
        challengeId: row.challenge_id,
        memberId: row.member_id,
        target: row.target, // personal target, or null to use the challenge's own
        silverAt: row.silver_at || null,
        goldAt: row.gold_at || null,
        joinedAt: row.joined_at,
        completedAt: row.completed_at || null,
    }
}

export function fromDbWorkoutLog(row) {
    return {
        id: row.id,
        memberId: row.member_id,
        workoutId: row.workout_id,
        kcal: row.kcal ?? 0,
        logDate: row.log_date,
        completedAt: row.completed_at,
    }
}

export function fromDbTrainerRating(row) {
    return {
        id: row.id,
        trainerId: row.trainer_id,
        memberId: row.member_id,
        rating: row.rating,
        comment: row.comment || '',
        updatedAt: row.updated_at,
    }
}

// ── Realtime Subscription ─────────────────────────────────────────────────────

export function subscribeToRealtimeChanges(onChange) {
    if (!isSupabaseConfigured || !supabase) return () => {}

    const tables = [
        'members', 'trainers', 'programs', 'workouts', 'diets',
        'sessions', 'progress_logs', 'progress_photos',
        'client_attendance', 'trainer_attendance',
        'notifications', 'messages', 'gym_settings', 'payments', 'trainer_ratings',
        'membership_renewals', 'challenges', 'challenge_participants', 'workout_logs', 'leads',
        'weekly_goals', 'renewal_reminders', 'parental_consents',
    ]

    let channel = supabase.channel('forge-realtime-sync')
    for (const table of tables) {
        channel = channel.on(
            'postgres_changes',
            { event: '*', schema: 'public', table },
            () => onChange(table)
        )
    }

    // Changes made while the connection was down are never sent, so reload once it is back
    let dropped = false
    channel.subscribe(status => {
        if (status !== 'SUBSCRIBED') dropped = true
        else if (dropped) { dropped = false; onChange() }
    })

    return () => {
        supabase.removeChannel(channel)
    }
}

// ── Mutations ─────────────────────────────────────────────────────────────────

export const db = {
    restoreLocalAccess(email) {
        if (email) unmarkAccountDeletedLocally(email)
    },

    async addMember(member) {
        unmarkAccountDeletedLocally(member?.email)
        if (!isSupabaseConfigured || !supabase) return
        // No restore_user_access here: a deleted member's old login is retired by the
        // create-member-account function and a fresh login is created instead
        const { error } = await supabase.from('members').upsert(toDbMember(member), { onConflict: 'gym_id,email' })
        if (error) throw error
    },

    async updateMember(payload) {
        if (!isSupabaseConfigured || !supabase || !isUuid(payload.id)) return
        const patch = memberPatch(payload)
        if (Object.keys(patch).length === 0) return
        const { error } = await supabase.from('members').update(patch).eq('id', payload.id)
        if (error) throw error
    },

    // Only the member themselves can change this (database trigger), so it is kept out of updateMember
    async setPhotosAllowed(memberId, allowed) {
        if (!isSupabaseConfigured || !supabase || !isUuid(memberId)) return
        const { error } = await supabase.from('members').update({ photos_allowed: allowed }).eq('id', memberId)
        if (error) throw error
    },

    async addParentalConsent({ memberId, parentName, parentPhone, photosAllowed }) {
        if (!isSupabaseConfigured || !supabase || !isUuid(memberId)) return
        const { error } = await supabase.from('parental_consents').insert({
            member_id: memberId, parent_name: parentName, parent_phone: parentPhone, photos_allowed: photosAllowed, version: LEGAL_VERSION,
        })
        if (error) throw error
    },

    async deleteParentalConsent(memberId) {
        if (!isSupabaseConfigured || !supabase || !isUuid(memberId)) return
        const { error } = await supabase.from('parental_consents').delete().eq('member_id', memberId)
        if (error) throw error
    },

    // Trainer assigns an unassigned member to themselves; the next sync corrects the UI if someone else got there first
    async claimMember(memberId) {
        if (!isSupabaseConfigured || !supabase || !isUuid(memberId)) return
        const { data, error } = await supabase.rpc('claim_member', { p_member_id: memberId })
        if (error) throw error
        else if (!data) console.error('Supabase claimMember: member already has a trainer')
    },

    async deleteMember(memberOrId) {
        const target = typeof memberOrId === 'string' ? { id: memberOrId } : (memberOrId || {})
        if (target.email) {
            removeLocalMemberAccount(target.email)
            markAccountDeletedLocally(target.email)
        }
        if (!isSupabaseConfigured || !supabase) return
        if (isUuid(target.id)) {
            const { error } = await supabase.from('members').delete().eq('id', target.id)
            if (error) throw error
        }
        if (isUuid(target.profileId) || target.email) {
            const { error: rpcErr } = await supabase.rpc('revoke_deleted_user', {
                p_profile_id: isUuid(target.profileId) ? target.profileId : null,
                p_email: target.email || null,
            })
            if (rpcErr && isUuid(target.profileId)) {
                await supabase.from('profiles').update({ deleted_at: new Date().toISOString() }).eq('id', target.profileId)
            }
        }
    },

    async bulkImportMembers(records) {
        if (!records.length) return
        records.forEach(r => unmarkAccountDeletedLocally(r?.email))
        if (!isSupabaseConfigured || !supabase) return
        const rows = records.map(toDbMember)
        const { error } = await supabase.from('members').upsert(rows, { onConflict: 'gym_id,email' })
        if (error) throw error
    },

    async addTrainer(trainer) {
        unmarkAccountDeletedLocally(trainer?.email)
        if (!isSupabaseConfigured || !supabase) return
        // No restore_user_access here: the database retires a removed person's old login, so they sign up again
        const { error } = await supabase.from('trainers').upsert(toDbTrainer(trainer), { onConflict: 'gym_id,email' })
        if (error) throw error
    },

    async updateTrainer(payload) {
        if (!isSupabaseConfigured || !supabase || !isUuid(payload.id)) return
        const patch = {}
        if (payload.name !== undefined) patch.name = payload.name
        if (payload.email !== undefined) patch.email = payload.email
        if (payload.phone !== undefined) patch.phone = payload.phone
        if (payload.specialization !== undefined) patch.specialization = payload.specialization
        if (payload.experience !== undefined) patch.experience = Number(payload.experience)
        if (payload.certifications !== undefined) patch.certifications = payload.certifications
        if (payload.status !== undefined) patch.status = payload.status
        if (payload.sessionsThisMonth !== undefined) patch.sessions_this_month = Number(payload.sessionsThisMonth)
        const { error } = await supabase.from('trainers').update(patch).eq('id', payload.id)
        if (error) throw error
    },

    async deleteTrainer(trainerOrId) {
        const target = typeof trainerOrId === 'string' ? { id: trainerOrId } : (trainerOrId || {})
        if (target.email) {
            removeLocalMemberAccount(target.email)
            markAccountDeletedLocally(target.email)
        }
        if (!isSupabaseConfigured || !supabase) return
        if (isUuid(target.id)) {
            const { error } = await supabase.from('trainers').delete().eq('id', target.id)
            if (error) throw error
        }
        if (isUuid(target.profileId) || target.email) {
            const { error: rpcErr } = await supabase.rpc('revoke_deleted_user', {
                p_profile_id: isUuid(target.profileId) ? target.profileId : null,
                p_email: target.email || null,
            })
            if (rpcErr && isUuid(target.profileId)) {
                await supabase.from('profiles').update({ deleted_at: new Date().toISOString() }).eq('id', target.profileId)
            }
        }
    },

    async bulkImportTrainers(records) {
        if (!isSupabaseConfigured || !supabase || !records.length) return
        const rows = records.map(toDbTrainer)
        const { error } = await supabase.from('trainers').upsert(rows, { onConflict: 'gym_id,email' })
        if (error) throw error
    },

    async addProgram(program) {
        if (!isSupabaseConfigured || !supabase) return
        const row = {
            ...(isUuid(program.id) ? { id: program.id } : {}),
            ...(isUuid(program.createdBy) ? { created_by: program.createdBy } : {}),
            name: program.name,
            goal: program.goal || null,
            level: program.level || null,
            days: program.days || [],
        }
        const { error } = await supabase.from('programs').insert(row)
        if (error) throw error
    },

    async deleteProgram(id) {
        if (!isSupabaseConfigured || !supabase || !isUuid(id)) return
        const { error } = await supabase.from('programs').delete().eq('id', id)
        if (error) throw error
    },

    // Save the new program's workouts first, then archive the member's previous ones (kept as history).
    // A failed save leaves the old workouts untouched; if only the archive step fails, both sets show
    // until the next assignment, which is better than none.
    async swapMemberProgramWorkouts(memberId, workouts, archivedAt) {
        if (!isSupabaseConfigured || !supabase || !isUuid(memberId)) return
        const rows = workouts.filter(w => isUuid(w.id)).map(w => ({
            id: w.id,
            member_id: memberId,
            trainer_id: isUuid(w.trainerId) ? w.trainerId : null,
            program_id: isUuid(w.programId) ? w.programId : null,
            program_name: w.programName || null,
            name: w.name,
            day: w.day,
            exercises: w.exercises,
        }))
        if (rows.length) {
            const { error: insErr } = await supabase.from('workouts').insert(rows)
            if (insErr) throw insErr
        }
        let archive = supabase.from('workouts').update({ archived_at: archivedAt })
            .eq('member_id', memberId).is('archived_at', null)
        if (rows.length) archive = archive.not('id', 'in', `(${rows.map(r => r.id).join(',')})`)
        const { error: archErr } = await archive
        if (archErr) throw archErr
    },

    async addProgressLog(memberId, log) {
        if (!isSupabaseConfigured || !supabase || !isUuid(memberId)) return
        const { error } = await supabase.from('progress_logs').insert({
            ...(isUuid(log.id) ? { id: log.id } : {}),
            member_id: memberId,
            date: log.date || todayISO(),
            weight: log.weight ?? null,
            bmi: log.bmi ?? null,
            body_fat: log.bodyFat ?? null,
            fat_free_weight: log.fatFreeWeight ?? null,
            visceral_fat: log.visceralFat ?? null,
            muscle_mass: log.muscleMass ?? null,
            bone_mass: log.boneMass ?? null,
            body_water: log.bodyWater ?? null,
            metabolic_age: log.age ?? null,
        })
        if (error) throw error
        // One check-in per day: drop that day's older entries only after the new one is saved
        if (log.date && isUuid(log.id)) {
            const { error: delErr } = await supabase.from('progress_logs').delete()
                .eq('member_id', memberId).eq('date', log.date).neq('id', log.id)
            if (delErr) console.error('Supabase replace same-day progress log error:', delErr.message)
        }
    },

    async addProgressPhoto(memberId, photo) {
        if (!isSupabaseConfigured || !supabase || !isUuid(memberId)) return
        const { error } = await supabase.from('progress_photos').insert({
            ...(isUuid(photo.id) ? { id: photo.id } : {}),
            member_id: memberId,
            photo_url: photo.url,
            caption: photo.caption || null,
            taken_at: photo.date || todayISO(),
        })
        if (error) throw error
    },

    async deleteProgressPhoto(photoId) {
        if (!isSupabaseConfigured || !supabase || !isUuid(photoId)) return
        const { error } = await supabase.from('progress_photos').delete().eq('id', photoId)
        if (error) throw error
    },

    async saveDietPlan(diet) {
        if (!isSupabaseConfigured || !supabase || !isUuid(diet.memberId)) return
        const { error } = await supabase.from('diets').upsert({
            member_id: diet.memberId,
            trainer_id: isUuid(diet.trainerId) ? diet.trainerId : null,
            target_calories: Number(diet.targetCalories || 2400),
            target_protein: Number(diet.targetProtein || 160),
            target_carbs: Number(diet.targetCarbs || 260),
            target_fat: Number(diet.targetFat || 70),
            meals: diet.meals || [],
            updated_at: new Date().toISOString(),
        }, { onConflict: 'member_id' })
        if (error) throw error
    },

    async addSession(session) {
        if (!isSupabaseConfigured || !supabase) return
        const { error } = await supabase.from('sessions').insert({
            ...(isUuid(session.id) ? { id: session.id } : {}),
            trainer_id: isUuid(session.trainerId) ? session.trainerId : null,
            member_id: isUuid(session.memberId) ? session.memberId : null,
            client_name: session.clientName,
            date: session.date,
            time_from: session.timeFrom,
            time_to: session.timeTo || null,
            notes: session.notes || null,
            status: session.status || 'Pending',
        })
        if (error) throw error
    },

    async updateSessionStatus(id, status) {
        if (!isSupabaseConfigured || !supabase || !isUuid(id)) return
        const { error } = await supabase.from('sessions').update({ status }).eq('id', id)
        if (error) throw error
    },

    async updateSessionAttendance({ id, status, checkIn, checkOut }) {
        if (!isSupabaseConfigured || !supabase || !isUuid(id)) return
        const patch = {}
        if (status !== undefined) patch.status = status
        if (checkIn !== undefined) patch.check_in = checkIn || null
        if (checkOut !== undefined) patch.check_out = checkOut || null
        const { error } = await supabase.from('sessions').update(patch).eq('id', id)
        if (error) throw error
    },

    // One rating per member per trainer: insert or overwrite
    async upsertTrainerRating({ trainerId, memberId, rating, comment }) {
        if (!isSupabaseConfigured || !supabase || !isUuid(trainerId) || !isUuid(memberId)) return
        const { error } = await supabase.from('trainer_ratings').upsert(
            { trainer_id: trainerId, member_id: memberId, rating, comment: comment || null, updated_at: new Date().toISOString() },
            { onConflict: 'trainer_id,member_id' },
        )
        if (error) throw error
    },

    async addClientAttendance(record) {
        if (!isSupabaseConfigured || !supabase || !isUuid(record.memberId)) return
        const { error } = await supabase.from('client_attendance').upsert({
            ...(isUuid(record.id) ? { id: record.id } : {}),
            member_id: record.memberId,
            member_name: record.memberName,
            date: record.date,
            time: record.time,
            marked_by: isUuid(record.markedBy) ? record.markedBy : null,
        }, { onConflict: 'member_id,date', ignoreDuplicates: true }) // already in today, from another device: keep the first
        if (error) throw error
    },

    // A renewal, a recorded payment or a new member's first payment: all saved together, or nothing is
    async saveMemberWithPayment(member, { payment, renewal, isNew = false, createdBy }) {
        if (isNew) unmarkAccountDeletedLocally(member?.email)
        if (!isSupabaseConfigured || !supabase || !isUuid(member.id)) return
        const { error } = await supabase.rpc('save_member_with_payment', {
            p_member: isNew ? toDbMember(member) : { id: member.id, ...memberPatch(member) },
            p_payment: payment && toDbPayment(payment, createdBy),
            p_renewal: renewal && toDbRenewal(renewal, createdBy),
            p_is_new: isNew,
        })
        if (error) throw error
    },

    // Add or edit: every field is sent, so the patch always matches the form
    async saveChallenge(challenge, createdBy) {
        if (!isSupabaseConfigured || !supabase || !isUuid(challenge.id)) return
        const { error } = await supabase.from('challenges').upsert({
            id: challenge.id,
            title: challenge.title,
            description: challenge.description || null,
            metric: challenge.metric,
            target: challenge.target,
            target_silver: challenge.targetSilver ?? null,
            target_gold: challenge.targetGold ?? null,
            personal_increase: challenge.personalIncrease ?? null,
            reward_points: challenge.rewardPoints,
            silver_points: challenge.silverPoints ?? 0,
            gold_points: challenge.goldPoints ?? 0,
            badge: challenge.badge || null,
            start_date: challenge.startDate,
            end_date: challenge.endDate,
            ...(isUuid(createdBy) ? { created_by: createdBy } : {}),
        })
        if (error) throw error
    },

    async deleteChallenge(id) {
        if (!isSupabaseConfigured || !supabase || !isUuid(id)) return
        const { error } = await supabase.from('challenges').delete().eq('id', id)
        if (error) throw error
    },

    async archiveChallenge({ id, archivedAt }) {
        if (!isSupabaseConfigured || !supabase || !isUuid(id)) return
        const { error } = await supabase.from('challenges').update({ archived_at: archivedAt }).eq('id', id)
        if (error) throw error
    },

    async joinChallenge({ id, challengeId, memberId, joinedAt }) {
        if (!isSupabaseConfigured || !supabase || !isUuid(challengeId) || !isUuid(memberId)) return
        const { error } = await supabase.from('challenge_participants').insert({
            ...(isUuid(id) ? { id } : {}),
            challenge_id: challengeId,
            member_id: memberId,
            joined_at: joinedAt,
        })
        if (error) throw error
    },

    async leaveChallenge({ challengeId, memberId }) {
        if (!isSupabaseConfigured || !supabase || !isUuid(challengeId) || !isUuid(memberId)) return
        const { error } = await supabase.from('challenge_participants').delete()
            .eq('challenge_id', challengeId).eq('member_id', memberId)
        if (error) throw error
    },

    // tiers: the fields newly reached; the database checks each target was met and sets its own time
    async completeChallenge({ challengeId, memberId, tiers }) {
        if (!isSupabaseConfigured || !supabase || !isUuid(challengeId) || !isUuid(memberId)) return
        const columns = { completedAt: 'completed_at', silverAt: 'silver_at', goldAt: 'gold_at' }
        const { error } = await supabase.from('challenge_participants')
            .update(Object.fromEntries(Object.entries(tiers).map(([field, at]) => [columns[field], at])))
            .eq('challenge_id', challengeId).eq('member_id', memberId)
        if (error) throw error
    },

    // Resolves true only if the row was saved; the unique (member, workout, local day) index
    // rejects a second completion of the same workout on the same day
    async addLead(lead) {
        if (!isSupabaseConfigured || !supabase || !isUuid(lead.id)) return
        const { error } = await supabase.from('leads').insert({ id: lead.id, ...toDbLead(lead) })
        if (error) throw error
    },

    // Members can't write leads directly; the database adds the friend as a lead of their gym
    async referFriend({ name, phone }) {
        if (!isSupabaseConfigured || !supabase) return
        const { error } = await supabase.rpc('refer_friend', { p_name: name, p_phone: phone })
        if (error) throw error
    },

    async setWeeklyGoal({ memberId, weekStart, goal }) {
        if (!isSupabaseConfigured || !supabase || !isUuid(memberId)) return
        const { error } = await supabase.from('weekly_goals')
            .upsert({ member_id: memberId, week_start: weekStart, goal }, { onConflict: 'member_id,week_start' })
        if (error) throw error
    },

    async addRenewalReminders(memberIds) {
        const rows = memberIds.filter(isUuid).map(id => ({ member_id: id }))
        if (!isSupabaseConfigured || !supabase || rows.length === 0) return
        const { error } = await supabase.from('renewal_reminders').insert(rows)
        if (error) throw error
    },

    async updateLead(lead) {
        if (!isSupabaseConfigured || !supabase || !isUuid(lead.id)) return
        const { error } = await supabase.from('leads').update(toDbLead(lead)).eq('id', lead.id)
        if (error) throw error
    },

    async addWorkoutLog(log) {
        if (!isSupabaseConfigured || !supabase || !isUuid(log.memberId)) return false
        const { error } = await supabase.from('workout_logs').insert({
            ...(isUuid(log.id) ? { id: log.id } : {}),
            member_id: log.memberId,
            workout_id: isUuid(log.workoutId) ? log.workoutId : null,
            kcal: log.kcal,
            log_date: log.logDate,
            completed_at: log.completedAt,
        })
        if (error?.code === '23505') return false
        if (error) throw error
        return true
    },

    async upsertTrainerAttendance(record) {
        if (!isSupabaseConfigured || !supabase || !isUuid(record.trainerId)) return
        const { error } = await supabase.from('trainer_attendance').upsert({
            trainer_id: record.trainerId,
            date: record.date,
            check_in: record.clockIn ?? record.checkIn ?? null,
            check_out: record.clockOut ?? record.checkOut ?? null,
            status: record.status || 'Present',
        }, { onConflict: 'trainer_id,date' })
        if (error) throw error
    },

    async updateWorkoutExercises(workoutId, exercises) {
        if (!isSupabaseConfigured || !supabase || !isUuid(workoutId)) return
        const { error } = await supabase.from('workouts').update({ exercises }).eq('id', workoutId)
        if (error) throw error
    },

    // One broadcast, or a list of personal reminders. A reminder without a usable member id is dropped, never sent to everyone.
    async addNotification(payload) {
        const rows = [].concat(payload).filter(n => !n.memberId || isUuid(n.memberId)).map(notif => ({
            ...(isUuid(notif.id) ? { id: notif.id } : {}),
            title: notif.title,
            message: notif.message,
            audience: notif.audience || 'all',
            channel: notif.channel || 'Push Notification',
            recipient_count: Number(notif.recipientCount || 0),
            ...(notif.memberId ? { member_id: notif.memberId } : {}),
        }))
        if (!isSupabaseConfigured || !supabase || rows.length === 0) return
        const { error } = await supabase.from('notifications').insert(rows)
        if (error) throw error
    },

    async addMessage(msg) {
        if (!isSupabaseConfigured || !supabase) return
        if (!isUuid(msg.senderId) || !isUuid(msg.receiverId)) return
        const { error } = await supabase.from('messages').insert({
            ...(isUuid(msg.id) ? { id: msg.id } : {}),
            sender_id: msg.senderId,
            receiver_id: msg.receiverId,
            content: msg.content,
        })
        if (error) throw error
    },

    async saveGymSettings(settings, ownerId) {
        if (!isSupabaseConfigured || !supabase || !isUuid(ownerId)) return
        const { error } = await supabase.from('gym_settings').upsert({
            owner_id: ownerId,
            gym_name: settings.gymName || DEFAULT_GYM_SETTINGS.gymName,
            currency: settings.currency || DEFAULT_GYM_SETTINGS.currency,
            logo_url: settings.logoUrl || null,
            theme: settings.theme || 'dark',
            tiers: settings.tiers || DEFAULT_GYM_SETTINGS.tiers,
            gst_registered: Boolean(settings.gstRegistered),
            gst_rate: settings.gstRate ? Number(settings.gstRate) : null,
            prices_include_gst: settings.pricesIncludeGst ?? true,
            updated_at: new Date().toISOString(),
        }, { onConflict: 'owner_id' })
        if (error) throw error
    },
}

// ── Gym Billing (Razorpay) ─────────────────────────────────────────────────────

export async function fetchGymBilling() {
    if (!isSupabaseConfigured || !supabase) return null
    const { data, error } = await supabase
        .from('gyms')
        .select('subscription_status, billing_status, billing_interval, grace_until, trial_ends_at, billing_exempt')
        .maybeSingle()
    if (error) {
        console.error('Supabase fetchGymBilling error:', error.message)
        return null
    }
    return data
}

// Creates the subscription server-side; returns { subscriptionId, keyId } for Razorpay Checkout.
export async function startGymSubscription(interval) {
    const { data, error } = await supabase.functions.invoke('create-subscription', { body: { interval } })
    if (error) {
        const body = await error.context?.json?.().catch(() => null)
        throw new Error(body?.error || 'Could not start the subscription.')
    }
    return data
}

// Lowercased emails already used by a Forge account or record (any gym/role) or by a login with no profile.
// Fails open (empty set) on error: the create-member-account function still rejects registered emails.
export async function fetchEmailsInUse(emails) {
    const list = [...new Set(emails.map(e => (e || '').trim().toLowerCase()).filter(Boolean))]
    if (!isSupabaseConfigured || !supabase || list.length === 0) return new Set()
    const { data, error } = await supabase.rpc('emails_in_use', { p_emails: list })
    if (error) {
        console.error('Supabase emails_in_use error:', error.message)
        return new Set()
    }
    return new Set(data || [])
}
