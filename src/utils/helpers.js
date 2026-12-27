import { MET_VALUES } from '../data/workouts'
import { membershipPlans as LEGACY_PLANS } from '../data/plans'
import { isSupabaseConfigured } from '../lib/supabase'

/**
 * Parse a YYYY-MM-DD or ISO date string to local midnight Date (a full timestamp uses its local day, not its UTC prefix)
 */
export function parseLocalDate(dateString) {
    if (!dateString) return null
    const str = String(dateString).trim()
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str)
    if (match) {
        return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    }
    const parsed = new Date(str)
    if (Number.isNaN(parsed.getTime())) return null
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
}

/**
 * Calculate calories burnt for an exercise using MET formula
 * Calories = MET × Weight(kg) × Duration(hours)
 */
export function calculateCalories(exerciseName, weightKg, durationMinutes) {
    const met = MET_VALUES[exerciseName] || 4.0
    return Math.round(met * weightKg * (durationMinutes / 60))
}

export const DEFAULT_WEIGHT_KG = 75

/**
 * Body weight for calorie estimates: the member's own, else the 75 kg default (callers label it)
 */
export function calorieWeight(member) {
    const kg = Number(member?.weight)
    return kg > 0 ? { kg, isDefault: false } : { kg: DEFAULT_WEIGHT_KG, isDefault: true }
}

// Builder sets carry no tempo or rest, so these are fixed assumptions
const SECONDS_PER_REP = 3
const REST_SECONDS_PER_SET = 60

/**
 * Exercise time in minutes: Σ per set (reps × 3 s, or the set's seconds when time-based) + 60 s rest after each set
 */
export function estimateExerciseMinutes(sets, isTimeBased) {
    const seconds = sets.reduce((total, set) => {
        const work = isTimeBased
            ? (Number(set.duration) || 30)
            : (Number(set.reps) || 10) * SECONDS_PER_REP
        return total + work + REST_SECONDS_PER_SET
    }, 0)
    return Math.max(1, Math.round(seconds / 60))
}

/**
 * Replace each ticked exercise's estimated duration with the time since the previous tick.
 * Kept only within 0.5×–2× the estimate (guards end-of-workout batch ticking and idle gaps);
 * the first tick has no start point, so it keeps the estimate.
 */
export function withTickedDurations(exercises) {
    const ticks = exercises
        .filter(e => e.completed && e.completedAt)
        .map(e => ({ id: e.id, at: new Date(e.completedAt).getTime() }))
        .filter(t => !Number.isNaN(t.at))
        .sort((a, b) => a.at - b.at)
    const actual = {}
    ticks.forEach((t, i) => {
        if (i > 0) actual[t.id] = (t.at - ticks[i - 1].at) / 60000
    })
    return exercises.map(e => {
        const estimate = e.duration || 10
        const mins = actual[e.id]
        return mins >= estimate * 0.5 && mins <= estimate * 2 ? { ...e, duration: mins } : e
    })
}

/**
 * Calculate total calories burnt for a list of exercises
 */
export function calculateTotalCalories(exercises, weightKg) {
    return exercises.reduce((total, ex) => {
        return total + calculateCalories(ex.name, weightKg, ex.duration || 10)
    }, 0)
}

const CURRENCY_CONFIG = {
    'INR (₹)': { locale: 'en-IN', currency: 'INR' },
    'USD ($)': { locale: 'en-US', currency: 'USD' },
    'EUR (€)': { locale: 'en-IE', currency: 'EUR' },
    'GBP (£)': { locale: 'en-GB', currency: 'GBP' },
}

/**
 * Format currency using configured gym currency (defaults to INR)
 */
export function formatCurrency(amount, currencySetting = 'INR (₹)') {
    const cfg = CURRENCY_CONFIG[currencySetting] || CURRENCY_CONFIG['INR (₹)']
    return new Intl.NumberFormat(cfg.locale, {
        style: 'currency',
        currency: cfg.currency,
        maximumFractionDigits: 0
    }).format(Number(amount) || 0)
}

/**
 * Format a date string to readable format
 */
// Today's date (YYYY-MM-DD) in the device's local time zone; toISOString() is UTC (yesterday before 05:30 IST)
export function todayISO() {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Member check-in QR is "<memberId>.<sig>": sig = first 64 bits of HMAC-SHA256(member's checkin_secret, "<memberId>.<30s window>")
export function checkInWindow(now = Date.now()) {
    return Math.floor(now / 30000)
}

// Signing key for a member's QR. Demo mode has no database secrets, so it falls back to the member id (demo data only).
export function checkInKey(member, memberId) {
    return member?.checkinSecret || (!isSupabaseConfigured ? memberId : null)
}

export async function checkInCode(key, memberId, window = checkInWindow()) {
    const enc = new TextEncoder()
    const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(`${memberId}.${window}`)), 0, 8)
    return `${memberId}.${[...sig].map(b => b.toString(16).padStart(2, '0')).join('')}`
}

export function checkInQRMemberId(data) {
    const dot = data.lastIndexOf('.')
    return dot > 0 ? data.slice(0, dot) : null
}

// True if data is this member's QR, correctly signed, from the current window or one either side (~60s of validity)
export async function verifyCheckInQR(data, key, memberId, now = Date.now()) {
    if (!key) return false
    const w = checkInWindow(now)
    for (const win of [w, w - 1, w + 1]) {
        if (await checkInCode(key, memberId, win) === data) return true
    }
    return false
}

// Share of members whose membership hasn't expired, as "85%"; "—" with no members
export function retentionPct(members) {
    if (!members.length) return '—'
    return `${Math.round(members.filter(m => computeMemberStatus(m.expiryDate, m.status) !== 'expired').length / members.length * 100)}%`
}

// Search ranking: fields are in priority order (e.g. [name, email, trainer]). Lower = better; -1 = no match.
// Within a field: starts with the query, then a word starts with it, then it appears anywhere.
export function searchRank(fields, query) {
    const q = (query || '').trim().toLowerCase()
    if (!q) return 0
    for (let i = 0; i < fields.length; i++) {
        const f = (fields[i] || '').toLowerCase()
        if (f.startsWith(q)) return i * 3
        if (f.split(/[\s@._-]+/).some(w => w.startsWith(q))) return i * 3 + 1
        if (f.includes(q)) return i * 3 + 2
    }
    return -1
}

// Items matching the query, best match first (stable, so equal matches keep their order)
export function rankBySearch(items, getFields, query) {
    return items
        .map(item => ({ item, rank: searchRank(getFields(item), query) }))
        .filter(r => r.rank >= 0)
        .sort((a, b) => a.rank - b.rank)
        .map(r => r.item)
}

// "07:00" (trainer bookings) or "07:00 AM" (member requests) -> minutes since midnight; null if unparseable
export function timeToMinutes(time) {
    const m = /^\s*(\d{1,2}):(\d{2})\s*([AaPp][Mm])?\s*$/.exec(time || '')
    if (!m) return null
    let h = Number(m[1])
    if (m[3]) h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0)
    return h * 60 + Number(m[2])
}

// Members may cancel a PT session only up to this many hours before it starts
export const MEMBER_CANCEL_NOTICE_HOURS = 12

// True when the session starts at least MEMBER_CANCEL_NOTICE_HOURS from now (unparseable times count as cancellable)
export function memberCanCancelSession(session, now = new Date()) {
    const d = parseLocalDate(session.date)
    const mins = timeToMinutes(session.timeFrom)
    if (!d || mins == null) return true
    d.setMinutes(mins)
    return d.getTime() - now.getTime() >= MEMBER_CANCEL_NOTICE_HOURS * 3600000
}

// Remember sessions this user cancelled themselves, so the TopBar bell doesn't alert them about it (per device)
export function rememberSelfCancelled(userKey, sessionId) {
    const key = `forge_self_cancelled_${userKey}`
    try {
        const prev = JSON.parse(localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify([...(Array.isArray(prev) ? prev : []), sessionId]))
    } catch { /* ignore storage errors */ }
}

export const HEATMAP_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const HEATMAP_HOURS = ['6a', '7a', '8a', '9a', '10a', '11a', '12p', '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p']

export const toISODate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// [start, end] YYYY-MM-DD of a preset timeframe; This Week / This Month run up to today
export function getTimeframeRange(timeframe, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const monday = new Date(today)
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
    if (timeframe === 'Last Week') {
        const start = new Date(monday); start.setDate(monday.getDate() - 7)
        const end = new Date(monday); end.setDate(monday.getDate() - 1)
        return [toISODate(start), toISODate(end)]
    }
    if (timeframe === 'This Month') return [toISODate(new Date(today.getFullYear(), today.getMonth(), 1)), toISODate(today)]
    return [toISODate(monday), toISODate(today)]
}

// Check-ins per weekday (Mon-first) x hour slot (6a-8p) within [start, end]
export function computeCheckInHeatmap(attendance, start, end) {
    const grid = HEATMAP_DAYS.map(() => HEATMAP_HOURS.map(() => 0))
    attendance.forEach(r => {
        if (!r.date || r.date < start || r.date > end) return
        const minutes = timeToMinutes(r.time)
        if (minutes == null) return
        const hIdx = Math.floor(minutes / 60) - 6
        if (hIdx < 0 || hIdx >= HEATMAP_HOURS.length) return
        const [y, m, d] = r.date.split('-').map(Number)
        grid[(new Date(y, m - 1, d).getDay() + 6) % 7][hIdx]++
    })
    return grid
}

// The trainer's sessions on that date whose time overlaps [timeFrom, timeTo); Cancelled and No-show never block
export function findSessionClashes(sessions, { trainerId, date, timeFrom, timeTo, excludeId }, blockingStatuses = ['Pending', 'Confirmed', 'Completed']) {
    const start = timeToMinutes(timeFrom)
    if (start == null) return []
    const end = timeToMinutes(timeTo) ?? start + 60 // shortcut: a session without an end time counts as 60 min
    return (sessions || []).filter(s => {
        if (s.id === excludeId || s.trainerId !== trainerId || s.date !== date || !blockingStatuses.includes(s.status)) return false
        const sStart = timeToMinutes(s.timeFrom)
        if (sStart == null) return false
        const sEnd = timeToMinutes(s.timeTo) ?? sStart + 60
        return sStart < end && start < sEnd
    })
}

// "07:00" (trainer bookings) or "07:00 AM" (member requests) -> "7:00 AM"; unreadable times shown as saved
export function formatTime12(t) {
    const mins = timeToMinutes(t)
    if (mins == null) return t
    const h = Math.floor(mins / 60)
    return `${h % 12 || 12}:${String(mins % 60).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}

// How a PT session reads to people: tab group, label and tag colour
export function sessionDisplay(session, today = todayISO()) {
    const { status, date } = session
    if (status === 'Cancelled') return { group: 'cancelled', label: 'Cancelled', tag: 'tag-danger' }
    if (status === 'Completed') return { group: 'history', label: 'Completed', tag: 'tag-success' }
    if (status === 'No-show') return { group: 'history', label: 'No-show', tag: 'tag-danger' }
    if (date < today) return { group: 'history', label: status === 'Confirmed' ? 'Not marked' : 'Not confirmed', tag: 'tag-info' }
    return { group: 'upcoming', label: status, tag: status === 'Confirmed' ? 'tag-success' : 'tag-warning' }
}

// Newest first: date, then start time
export function sortSessionsNewestFirst(sessions) {
    return [...sessions].sort((a, b) =>
        b.date.localeCompare(a.date) || (timeToMinutes(b.timeFrom) ?? 0) - (timeToMinutes(a.timeFrom) ?? 0))
}

export function formatDate(dateString) {
    const d = parseLocalDate(dateString) || new Date(dateString)
    if (Number.isNaN(d.getTime())) return '—'
    return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    })
}

/**
 * Get relative time (e.g., "2 days ago")
 */
export function timeAgo(dateString) {
    const now = new Date()
    const date = new Date(dateString)
    const diffMs = now - date
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

    if (diffDays === 0) return 'Today'
    if (diffDays === 1) return 'Yesterday'
    if (diffDays < 7) return `${diffDays} days ago`
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`
    return `${Math.floor(diffDays / 30)} months ago`
}

/**
 * Get whole calendar days until a date (negative = past due)
 */
export function daysUntil(dateString) {
    const target = parseLocalDate(dateString)
    if (!target) return 0
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    return Math.round((target - today) / (1000 * 60 * 60 * 24))
}

// Monthly trainer rating: due every 30 days counted from the join date (first one on day 30),
// unless the member already rated within the current 30-day cycle.
export function isTrainerRatingDue(joinDate, lastRatedAt, now = new Date()) {
    const join = parseLocalDate(joinDate)
    if (!join) return false
    const DAY = 1000 * 60 * 60 * 24
    const daysIn = Math.floor((now - join) / DAY)
    if (daysIn < 30) return false
    const cycleStart = join.getTime() + Math.floor(daysIn / 30) * 30 * DAY
    return !lastRatedAt || new Date(lastRatedAt).getTime() < cycleStart
}

/**
 * Derive date-driven membership status ('active' | 'expiring' | 'expired') from expiryDate.
 * Expiring window is 0..EXPIRING_WINDOW_DAYS days remaining (inclusive).
 */
export const EXPIRING_WINDOW_DAYS = 7

export function computeMemberStatus(expiryDate, fallbackStatus = 'active') {
    if (!expiryDate) return fallbackStatus || 'active'
    const target = parseLocalDate(expiryDate)
    if (!target) return fallbackStatus || 'active'
    const days = daysUntil(expiryDate)
    if (days < 0) return 'expired'
    if (days <= EXPIRING_WINDOW_DAYS) return 'expiring'
    return 'active'
}

/**
 * Badge definitions
 */
export const BADGES = {
    'first-flame': { name: 'First Flame', icon: '🔥', description: '3-day workout streak' },
    'iron-week': { name: 'Iron Week', icon: '⚡', description: '7-day workout streak' },
    'forge-master': { name: 'Forge Master', icon: '💪', description: '30-day workout streak' },
    'century': { name: 'Century', icon: '👑', description: '100 workouts logged' },
    'champion': { name: 'Champion', icon: '🏆', description: 'Won a challenge' }
}

/**
 * Get initials from a name
 */
export function getInitials(name) {
    return name
        .split(' ')
        .map(n => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
}

/**
 * Get status color class
 */
export function getStatusTag(status) {
    switch (status) {
        case 'active': return 'tag-success'
        case 'expiring': return 'tag-warning'
        case 'expired': return 'tag-danger'
        case 'paid': return 'tag-success'
        case 'pending': return 'tag-warning'
        case 'overdue': return 'tag-danger'
        default: return 'tag-info'
    }
}

/**
 * Generate a standard UUID v4 (uses crypto.randomUUID when available)
 */
export function generateUuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID()
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0
        const v = c === 'x' ? r : (r & 0x3 | 0x8)
        return v.toString(16)
    })
}

export const isUuid = (v) =>
    typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

/**
 * Resolve the member record belonging to the authenticated user.
 * Matches by profileId (Supabase auth uid), table id (demo mode), or email.
 */
export function findCurrentMember(members = [], user) {
    if (!members.length) return null
    if (!user) return members[0]
    const emailLower = user.email?.toLowerCase()
    const match = members.find(m =>
        (m.profileId && m.profileId === user.id) ||
        m.id === user.id ||
        (emailLower && m.email?.toLowerCase() === emailLower)
    )
    if (match) return match
    // Only fall back to first member in local demo mode (non-UUID demo ids)
    return !isUuid(user.id) ? members[0] : null
}

/**
 * Resolve the trainer record belonging to the authenticated user.
 * Matches by profileId (Supabase auth uid), table id (demo mode), or email.
 */
export function findCurrentTrainer(trainers = [], user) {
    if (!trainers.length) return null
    if (!user) return trainers[0]
    const emailLower = user.email?.toLowerCase()
    const match = trainers.find(t =>
        (t.profileId && t.profileId === user.id) ||
        t.id === user.id ||
        (emailLower && t.email?.toLowerCase() === emailLower)
    )
    if (match) return match
    return !isUuid(user.id) ? trainers[0] : null
}

/**
 * Convert a multi-day WorkoutBuilder program into member workout entries.
 */
export function programToMemberWorkouts(program, memberId, trainerId = null) {
    if (!program || !Array.isArray(program.days) || !memberId) return []
    return program.days.map(day => ({
        id: generateUuid(),
        memberId,
        trainerId: trainerId || null,
        programId: program.id,
        programName: program.name,
        createdAt: todayISO(),
        name: day.label ? `${program.name} — ${day.label}` : program.name,
        day: day.day || 'Monday',
        exercises: (day.exercises || []).map(ex => {
            const firstSet = ex.sets?.[0] || {}
            const setCount = ex.sets?.length || 1
            const durationMins = estimateExerciseMinutes(ex.sets?.length ? ex.sets : [{}], ex.isTimeBased)
            return {
                id: ex.id || generateUuid(),
                name: ex.name,
                sets: setCount,
                reps: ex.isTimeBased ? `${firstSet.duration ?? 30}s` : (firstSet.reps ?? 10),
                rest: `${REST_SECONDS_PER_SET}s`,
                weight: ex.showWeight && firstSet.weight ? `${firstSet.weight}kg` : 'BW',
                duration: durationMins,
                completed: false,
            }
        }),
    }))
}

export const DEFAULT_GYM_SETTINGS = {
    gymName: 'Forge Fitness Hub',
    currency: 'INR (₹)',
    logoUrl: '',
    theme: 'dark',
    gstRegistered: false,
    gstRate: '',
    pricesIncludeGst: true,
    tiers: [
        { id: 'tier-basic', name: 'Basic', price: '1500', duration: '30', membershipType: 'regular', features: 'Access to gym equipment' },
        { id: 'tier-standard', name: 'Standard', price: '2500', duration: '90', membershipType: 'regular', features: 'Equipment + Group Classes' },
        { id: 'tier-pt', name: 'Premium (PT)', price: '6000', duration: '30', membershipType: 'pt', features: 'All access + Personal Trainer' },
    ],
}

// Whole years from a YYYY-MM-DD date of birth to today
export function ageFromDob(dob) {
    const [y, m, d] = dob.split('-').map(Number)
    const now = new Date()
    const hadBirthday = now.getMonth() + 1 > m || (now.getMonth() + 1 === m && now.getDate() >= d)
    return now.getFullYear() - y - (hadBirthday ? 0 : 1)
}

export const isMinor = dob => Boolean(dob) && ageFromDob(dob) < 18
{
    const eighteen = new Date(), tomorrow = new Date()
    eighteen.setFullYear(eighteen.getFullYear() - 18)
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setFullYear(tomorrow.getFullYear() - 18)
    console.assert(!isMinor(toISODate(eighteen)) && isMinor(toISODate(tomorrow)) && !isMinor(''), 'isMinor')
}

/**
 * Normalize owner-configured Settings tiers into selectable membership plans.
 */
export function getMembershipPlansFromSettings(settings) {
    const rawTiers = Array.isArray(settings?.tiers) && settings.tiers.length > 0
        ? settings.tiers
        : DEFAULT_GYM_SETTINGS.tiers

    return rawTiers.map((tier, index) => {
        const name = (tier.name || `Tier ${index + 1}`).trim()
        const inferredType = tier.membershipType || (/\bpt\b|personal/i.test(name) ? 'pt' : 'regular')
        return {
            id: String(tier.id ?? `tier-${index + 1}`),
            name,
            price: Math.max(0, Number(tier.price) || 0),
            duration: Math.max(1, Number(tier.duration) || 30),
            membershipType: inferredType === 'pt' ? 'pt' : 'regular',
            features: tier.features || '',
        }
    })
}

/**
 * Resolve the plan object for a member from custom Settings tiers first,
 * falling back to legacy static plans if the member references an old planId.
 */
export function resolveMemberPlan(member, settings) {
    if (!member) return null
    const customPlans = getMembershipPlansFromSettings(settings)
    const planIdStr = member.planId != null ? String(member.planId) : ''
    const byId = customPlans.find(p => p.id === planIdStr)
    if (byId) return byId
    if (member.plan) {
        const byName = customPlans.find(p => p.name.toLowerCase() === String(member.plan).toLowerCase())
        if (byName) return byName
    }
    const legacy = LEGACY_PLANS.find(p => p.id === planIdStr)
    if (legacy) {
        return {
            ...legacy,
            membershipType: member.membershipType || 'regular',
            features: '',
        }
    }
    return null
}

/**
 * What the member's current plan period costs: the price agreed when they joined or renewed, else the plan's
 * price today (older records). Null without a plan.
 */
export function getAgreedPrice(member, settings) {
    return member?.planPrice ?? resolveMemberPlan(member, settings)?.price ?? null
}

/**
 * Amount still owed for the member's current plan period: agreed price − discount − payments in the period.
 * A payment belongs to the period if made on/after joinDate, or up to EXPIRING_WINDOW_DAYS + 1 days before it
 * (early renewals start the day after the old expiry but the payment is stamped on the renewal day).
 */
export function getMemberPendingAmount(member, payments, settings) {
    const price = getAgreedPrice(member, settings)
    if (price == null || !member.joinDate) return 0
    const start = parseLocalDate(member.joinDate)
    if (!start) return 0
    start.setDate(start.getDate() - EXPIRING_WINDOW_DAYS - 1)
    const paid = (payments || [])
        .filter(p => p.memberId === member.id && p.paidAt && new Date(p.paidAt) >= start)
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    return Math.max(0, price - (Number(member.discount) || 0) - paid)
}
{
    const settings = { tiers: [{ id: 1, name: 'Basic', price: '1800' }] }
    const m = { id: 'm', planId: '1', joinDate: '2026-06-01', discount: 0 }
    const paid = [{ memberId: 'm', amount: 1500, paidAt: '2026-06-01T10:00:00Z' }]
    console.assert(getMemberPendingAmount({ ...m, planPrice: 1500 }, paid, settings) === 0 && getMemberPendingAmount(m, paid, settings) === 300
        && getMemberPendingAmount({ ...m, planId: 'gone', planPrice: 2000 }, paid, settings) === 500 && getMemberPendingAmount({ ...m, planId: '' }, paid, settings) === 0, 'getMemberPendingAmount')
}

/* ── Renewals ──
 * Renewing up to RENEWAL_GRACE_DAYS after expiry (or any time before) is a renewal; later is churn + rejoin.
 * A renewal belongs to the month its previous expiry fell in; plan change compares total list prices. */
export const RENEWAL_GRACE_DAYS = 15

const shiftISO = (iso, days) => {
    const d = parseLocalDate(iso)
    d.setDate(d.getDate() + days)
    return toISODate(d)
}

export function classifyRenewal(previousExpiry, renewedOn, previousPrice, newPrice) {
    const kind = renewedOn <= shiftISO(previousExpiry, RENEWAL_GRACE_DAYS) ? 'renewal' : 'rejoin'
    const before = Number(previousPrice), after = Number(newPrice)
    const planChange = previousPrice == null || newPrice == null || before === after ? 'none' : after > before ? 'upsell' : 'downgrade'
    return { kind, planChange }
}

// Latest "YYYY-MM" whose renewal grace period has fully passed
export function lastCompletedRenewalMonth(today = todayISO()) {
    const [y, m] = today.split('-').map(Number)
    let end = toISODate(new Date(y, m - 1, 0))
    if (shiftISO(end, RENEWAL_GRACE_DAYS) >= today) {
        const [ey, em] = end.split('-').map(Number)
        end = toISODate(new Date(ey, em - 1, 0))
    }
    return end.slice(0, 7)
}

// Memberships due in `month`: recorded renewals/rejoins of that due date, plus members still expiring in it (churned)
export function computeRenewalStats(renewals, members, month) {
    const seen = new Set()
    const rows = (renewals || []).filter(r => {
        const key = `${r.memberId}:${r.previousExpiry}`
        if (!r.previousExpiry?.startsWith(month) || seen.has(key)) return false
        seen.add(key)
        return true
    })
    const recorded = new Set(rows.map(r => r.memberId))
    const churned = (members || []).filter(m => m.expiryDate?.startsWith(month) && !recorded.has(m.id)).length
    const renewed = rows.filter(r => r.kind === 'renewal')
    const due = rows.length + churned
    return {
        due,
        renewed: renewed.length,
        rate: due ? Math.round(renewed.length / due * 100) : null,
        upsells: renewed.filter(r => r.planChange === 'upsell').length,
        downgrades: renewed.filter(r => r.planChange === 'downgrade').length,
    }
}

console.assert(
    classifyRenewal('2026-11-30', '2026-12-15', 1000, 1000).kind === 'renewal'
    && classifyRenewal('2026-11-30', '2026-12-16', 1000, 2000).kind === 'rejoin'
    && classifyRenewal('2026-11-30', '2026-10-01', 2000, 1000).planChange === 'downgrade'
    && classifyRenewal('2026-11-30', '2026-11-30', 1000, 1500).planChange === 'upsell'
    && lastCompletedRenewalMonth('2026-12-16') === '2026-11'
    && lastCompletedRenewalMonth('2026-12-15') === '2026-10'
    && lastCompletedRenewalMonth('2026-01-20') === '2025-12',
    'renewal rules'
)
console.assert((() => {
    const s = computeRenewalStats(
        [
            { memberId: 'a', previousExpiry: '2026-11-30', kind: 'renewal', planChange: 'upsell' },
            { memberId: 'a', previousExpiry: '2026-11-30', kind: 'renewal', planChange: 'upsell' },
            { memberId: 'b', previousExpiry: '2026-11-10', kind: 'rejoin', planChange: 'none' },
        ],
        [{ id: 'c', expiryDate: '2026-11-05' }, { id: 'd', expiryDate: '2026-12-05' }],
        '2026-11'
    )
    return s.due === 3 && s.renewed === 1 && s.rate === 33 && s.upsells === 1
})(), 'computeRenewalStats')

/* ── Per-user theme preference (trainer/member), stored in this browser only. '' = follow gym theme. ── */
const themePrefKey = (userId) => `forge-theme-${userId}`

export function getUserThemePref(userId) {
    if (!userId) return ''
    try { return localStorage.getItem(themePrefKey(userId)) || '' } catch { return '' }
}

export function setUserThemePref(userId, theme) {
    if (!userId) return
    try {
        if (theme) localStorage.setItem(themePrefKey(userId), theme)
        else localStorage.removeItem(themePrefKey(userId))
    } catch { /* storage unavailable: preference just won't persist */ }
}

// Payment records joined with member/plan info, newest first (Revenue page + exports)
// Payment totals for the last `months` calendar months (local time), oldest first; empty months are 0.
// growth is % vs the previous month, null when that month had no revenue.
export function monthlyRevenue(payments, months = 7, now = new Date()) {
    const keyOf = d => `${d.getFullYear()}-${d.getMonth()}`
    const totals = {}
    payments.forEach(p => {
        if (!p.paidAt) return
        const d = new Date(p.paidAt)
        if (!Number.isNaN(d.getTime())) totals[keyOf(d)] = (totals[keyOf(d)] || 0) + (Number(p.amount) || 0)
    })
    const rows = []
    for (let i = months; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        rows.push({ month: d.toLocaleString('en-IN', { month: 'short' }), value: totals[keyOf(d)] || 0 })
    }
    // rows[0] is the month before the window, used only for the first month's growth
    return rows.slice(1).map((r, i) => {
        const prev = rows[i].value
        return { ...r, growth: prev > 0 ? Number(((r.value - prev) / prev * 100).toFixed(1)) : null }
    })
}

export function buildPaymentHistory(payments, members, settings) {
    return payments.map((p, i) => {
        const m = members.find(mem => mem.id === p.memberId)
        const planName = m ? (resolveMemberPlan(m, settings)?.name || m.plan || '') : ''
        const receiptSuffix = String(p.id || i).replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase().padStart(4, '0')

        return {
            id: p.id || i,
            member: m?.name || p.memberName || '—',
            plan: planName,
            type: m?.membershipType,
            amount: p.amount || 0,
            date: p.paidAt,
            // older payments predate the method column; treat them as Cash
            method: p.method || 'Cash',
            receipt: `REC-${receiptSuffix}`
        }
    }).sort((a, b) => new Date(b.date) - new Date(a.date))
}

// Text starting like a formula gets a leading ' so spreadsheets don't run it; numbers and phones (+91 …) stay as they are.
const csvCell = (val) => {
    const text = String(val ?? '')
    const safe = /^[=@\t\r]/.test(text) || (/^[+-]/.test(text) && !/^[+-][\d\s().-]*$/.test(text)) ? `'${text}` : text
    return `"${safe.replace(/"/g, '""')}"`
}
console.assert(csvCell('=1+1') === '"\'=1+1"' && csvCell('+91 98111 22334') === '"+91 98111 22334"' && csvCell('a "b"') === '"a ""b"""' && csvCell(null) === '""', 'csvCell')

export function downloadCsv(filename, headers, rows) {
    const lines = [headers, ...rows].map(row => row.map(csvCell).join(','))
    // The leading BOM makes Excel read the file as UTF-8
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}

export function downloadRevenueCsv(paymentHistory, exportRange = 'Monthly', exportPlan = 'All Plans') {
    const now = new Date()
    const maxDays = {
        'Weekly': 7,
        'Monthly': 30,
        'Quarterly': 90,
        'Half Yearly': 180,
        'Yearly': 365,
        'All Time': Infinity,
    }[exportRange] ?? Infinity

    const rows = paymentHistory.filter(p => {
        if (exportPlan === 'Premium / PT Only' && p.type !== 'pt') return false
        if (exportPlan === 'Standard / Regular Only' && p.type === 'pt') return false
        if (Number.isFinite(maxDays)) {
            const diffDays = (now - new Date(p.date)) / (1000 * 60 * 60 * 24)
            if (diffDays > maxDays) return false
        }
        return true
    })

    downloadCsv(
        `forge-revenue-${exportRange.toLowerCase().replace(/\s+/g, '-')}.csv`,
        ['Receipt No', 'Date', 'Member Name', 'Plan', 'Payment Method', 'Amount (INR)'],
        rows.map(r => [
            r.receipt,
            formatDate(r.date),
            r.member,
            r.plan || (r.type === 'pt' ? 'Premium' : 'Standard'),
            r.method,
            r.amount,
        ]),
    )
}

export const CHALLENGE_METRICS = {
    checkins: { label: 'Gym check-ins', unit: 'check-ins' },
    workouts: { label: 'Workouts completed', unit: 'workouts' },
    kcal: { label: 'Calories burned', unit: 'kcal' },
}

/**
 * A member's progress on a challenge, counted only between its start and end dates (inclusive, local days).
 * Check-ins count distinct days; workouts and kcal come from workout_logs.
 */
export function getChallengeProgress(challenge, memberId, clientAttendance = [], workoutLogs = []) {
    const inWindow = (day) => Boolean(day) && day >= challenge.startDate && day <= challenge.endDate
    if (challenge.metric === 'checkins') {
        return new Set(clientAttendance.filter(a => a.memberId === memberId && inWindow(a.date)).map(a => a.date)).size
    }
    const logs = workoutLogs.filter(l => l.memberId === memberId && inWindow(l.logDate))
    return challenge.metric === 'kcal' ? logs.reduce((sum, l) => sum + (l.kcal || 0), 0) : logs.length
}

/* A personal challenge's target on joining: the last 4 weeks' pace plus personalIncrease %, never below the
 * challenge's own target. guard_challenge_participation() in schema.sql has the same rule and sets the stored value. */
export function personalTarget(challenge, memberId, clientAttendance, workoutLogs, today = todayISO()) {
    if (!challenge.personalIncrease) return null
    const days = Math.round((parseLocalDate(challenge.endDate) - parseLocalDate(challenge.startDate)) / 86400000) + 1
    const recent = getChallengeProgress({ metric: challenge.metric, startDate: shiftISO(today, -28), endDate: shiftISO(today, -1) }, memberId, clientAttendance, workoutLogs)
    const target = Math.ceil(recent * days * (100 + challenge.personalIncrease) / 2800)
    return Math.max(challenge.target, challenge.metric === 'checkins' ? Math.min(target, days) : target)
}

/* The steps of a challenge for one member: Bronze is the main target (or their personal one), Silver and Gold are
 * optional. field is the participant field set when that tier's reward is claimed. */
export function challengeTiers(challenge, participation) {
    return [
        { field: 'completedAt', label: challenge.targetSilver ? 'Bronze' : 'Goal', target: participation?.target ?? challenge.target, points: challenge.rewardPoints },
        { field: 'silverAt', label: 'Silver', target: challenge.targetSilver, points: challenge.silverPoints },
        { field: 'goldAt', label: 'Gold', target: challenge.targetGold, points: challenge.goldPoints },
    ].filter(t => t.target)
}

if (import.meta.env?.DEV) {
    const ch = { metric: 'checkins', startDate: '2026-01-01', endDate: '2026-01-31' }
    const att = [{ memberId: 'm', date: '2026-01-05' }, { memberId: 'm', date: '2026-01-05' }, { memberId: 'm', date: '2026-02-01' }, { memberId: 'x', date: '2026-01-06' }]
    const logs = [{ memberId: 'm', kcal: 100, logDate: '2026-01-10' }, { memberId: 'm', kcal: 50, logDate: '2025-12-31' }]
    console.assert(getChallengeProgress(ch, 'm', att, logs) === 1, 'challenge check-ins: distinct in-window days')
    console.assert(getChallengeProgress({ ...ch, metric: 'kcal' }, 'm', att, logs) === 100, 'challenge kcal: in-window sum')
    console.assert(getChallengeProgress({ ...ch, metric: 'workouts' }, 'm', att, logs) === 1, 'challenge workouts: in-window count')
    const personal = { metric: 'checkins', startDate: '2026-01-10', endDate: '2026-02-06', target: 1, personalIncrease: 20 } // 28 days
    console.assert(personalTarget(personal, 'm', att, logs, '2026-01-10') === 2 && personalTarget({ ...personal, target: 9 }, 'm', att, logs, '2026-01-10') === 9
        && personalTarget({ ...personal, metric: 'kcal' }, 'm', att, logs, '2026-01-11') === 180, 'personalTarget')
}
