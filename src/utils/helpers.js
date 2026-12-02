import { MET_VALUES } from '../data/workouts'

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

/**
 * Format currency in INR
 */
export function formatCurrency(amount) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0
    }).format(amount)
}

/**
 * Format a date string to readable format
 */
export function formatDate(dateString) {
    return new Date(dateString).toLocaleDateString('en-IN', {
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
 * Get days until a date
 */
export function daysUntil(dateString) {
    const now = new Date()
    const date = new Date(dateString)
    return Math.ceil((date - now) / (1000 * 60 * 60 * 24))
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
        { id: 1, name: 'Basic', price: '1500', features: 'Access to gym equipment' },
        { id: 2, name: 'Standard', price: '2500', features: 'Equipment + Group Classes' },
        { id: 3, name: 'Premium (PT)', price: '6000', features: 'All access + Personal Trainer' },
    ],
}
