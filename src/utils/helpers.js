import { MET_VALUES } from '../data/workouts'
import { membershipPlans as LEGACY_PLANS } from '../data/plans'

/**
 * Parse a YYYY-MM-DD or ISO date string to local midnight Date
 */
function parseLocalDate(dateString) {
    if (!dateString) return null
    const str = String(dateString).trim()
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(str)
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

/**
 * Derive date-driven membership status ('active' | 'expiring' | 'expired') from expiryDate.
 * Expiring window is 0..30 days remaining (inclusive).
 */
export function computeMemberStatus(expiryDate, fallbackStatus = 'active') {
    if (!expiryDate) return fallbackStatus || 'active'
    const target = parseLocalDate(expiryDate)
    if (!target) return fallbackStatus || 'active'
    const days = daysUntil(expiryDate)
    if (days < 0) return 'expired'
    if (days <= 30) return 'expiring'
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
        name: day.label ? `${program.name} — ${day.label}` : program.name,
        day: day.day || 'Monday',
        exercises: (day.exercises || []).map(ex => {
            const firstSet = ex.sets?.[0] || {}
            const setCount = ex.sets?.length || 1
            const durationMins = ex.isTimeBased
                ? Math.max(1, Math.round(((Number(firstSet.duration) || 30) * setCount) / 60))
                : Math.max(5, setCount * 3)
            return {
                id: ex.id || generateUuid(),
                name: ex.name,
                sets: setCount,
                reps: ex.isTimeBased ? `${firstSet.duration ?? 30}s` : (firstSet.reps ?? 10),
                rest: '60s',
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
    tiers: [
        { id: 'tier-basic', name: 'Basic', price: '1500', duration: '30', membershipType: 'regular', features: 'Access to gym equipment' },
        { id: 'tier-standard', name: 'Standard', price: '2500', duration: '90', membershipType: 'regular', features: 'Equipment + Group Classes' },
        { id: 'tier-pt', name: 'Premium (PT)', price: '6000', duration: '30', membershipType: 'pt', features: 'All access + Personal Trainer' },
    ],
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
 * Dues for a member's current plan: total = plan price − discount,
 * paid = member.amountPaid (running total for the current plan), pending = remainder.
 */
export function getMemberDues(member, settings) {
    const paid = Number(member?.amountPaid) || 0
    const plan = resolveMemberPlan(member, settings)
    if (!plan) return { total: paid, paid, pending: 0 }
    const total = Math.max(0, plan.price - (Number(member.discount) || 0))
    return { total, paid, pending: Math.max(0, total - paid) }
}

/**
 * Build a trailing N-month revenue + MoM growth series from real payment records.
 */
export function buildMonthlyRevenueSeries(payments = [], monthsCount = 7) {
    const now = new Date()
    const buckets = []
    for (let i = monthsCount - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        buckets.push({
            year: d.getFullYear(),
            monthIndex: d.getMonth(),
            month: d.toLocaleDateString('en-IN', { month: 'short' }),
            value: 0,
        })
    }

    for (const p of payments) {
        const raw = p.date || p.paidAt
        const d = parseLocalDate(raw) || (raw ? new Date(raw) : null)
        if (!d || Number.isNaN(d.getTime())) continue
        const bucket = buckets.find(b => b.year === d.getFullYear() && b.monthIndex === d.getMonth())
        if (bucket) {
            bucket.value += Number(p.amount ?? p.amountPaid ?? 0) || 0
        }
    }

    return buckets.map((b, idx, arr) => {
        const prev = idx > 0 ? arr[idx - 1].value : 0
        const growth = prev > 0 ? parseFloat((((b.value - prev) / prev) * 100).toFixed(1)) : (b.value > 0 && idx > 0 ? 100 : 0)
        return {
            month: b.month,
            value: Math.round(b.value),
            growth,
        }
    })
}
