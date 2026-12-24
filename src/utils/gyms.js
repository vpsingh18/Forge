import { FORGE_PRICES } from '../data/forgePrices'
import { formatDate, toISODate } from './helpers'

// Forge admin: what each gym's billing state means, shared by the admin pages
export const TRIAL_ENDING_DAYS = 7
export const isoDay = iso => toISODate(new Date(iso))
export const localDay = iso => formatDate(isoDay(iso))

export function gymStatus(gym) {
    if (gym.billing_exempt) return { key: 'free', label: 'Free', tag: 'tag-info' }
    if (!gym.can_write) return { key: 'readOnly', label: 'Read-only', tag: 'tag-danger' }
    if (gym.billing_status === 'active') return { key: 'paid', label: 'Paid', tag: 'tag-success' }
    if (gym.on_trial) return { key: 'trial', label: `Trial until ${localDay(gym.trial_ends_at)}`, tag: 'tag-warning' }
    return { key: 'due', label: 'Payment due', tag: 'tag-warning' }
}

const isTrialEnding = g => gymStatus(g).key === 'trial' && g.trial_days_left <= TRIAL_ENDING_DAYS
export const isOverLimit = g => g.active_members > g.member_limit

// Counted from gymStatus, so the cards always agree with the Status column
export function gymKpis(gyms) {
    const count = test => gyms.filter(test).length
    const withStatus = key => count(g => gymStatus(g).key === key)
    const pastTrial = gyms.filter(g => !g.billing_exempt && !g.on_trial)
    const paidAfterTrial = pastTrial.filter(g => gymStatus(g).key === 'paid').length
    const paying = gyms.filter(g => gymStatus(g).key === 'paid')
    const monthly = paying.filter(g => g.billing_interval === 'monthly').length
    const yearly = paying.filter(g => g.billing_interval === 'yearly').length
    const activeMembers = gyms.reduce((sum, g) => sum + g.active_members, 0)
    return {
        total: gyms.length,
        newThisMonth: count(g => g.new_this_month),
        founding: count(g => g.founding),
        free: withStatus('free'),
        paid: paying.length,
        monthly,
        yearly,
        // Unknown, not zero, when a paying gym's plan is missing (e.g. schema.sql not re-run yet)
        mrr: monthly + yearly === paying.length ? Math.round(monthly * FORGE_PRICES.monthly + yearly * FORGE_PRICES.yearly / 12) : null,
        trial: withStatus('trial'),
        trialEnding: count(isTrialEnding),
        due: withStatus('due'),
        readOnly: withStatus('readOnly'),
        pastTrial: pastTrial.length,
        paidAfterTrial,
        paidAfterTrialPct: pastTrial.length ? Math.round(paidAfterTrial / pastTrial.length * 100) : null,
        activeMembers,
        avgMembers: gyms.length ? Math.round(activeMembers / gyms.length) : 0,
        overLimit: count(isOverLimit),
    }
}
// What the admin should act on, most urgent first. A gym can appear twice, e.g. unpaid and over its limit.
export function gymAlerts(gyms) {
    const having = (test, kind, tag, label, to) => gyms.filter(test).map(g => ({ id: `${g.id}-${kind}`, name: g.name, tag, label: label(g), to }))
    const is = key => g => gymStatus(g).key === key
    const daysLeft = g => (g.trial_days_left <= 0 ? 'today' : g.trial_days_left === 1 ? 'tomorrow' : `in ${g.trial_days_left} days`)
    return [
        ...having(is('readOnly'), 'readOnly', 'tag-danger', () => 'Read-only until it pays', '/admin/billing'),
        ...having(is('due'), 'due', 'tag-warning', () => 'Payment due', '/admin/billing'),
        ...having(isTrialEnding, 'trial', 'tag-warning', g => `Trial ends ${daysLeft(g)}`, '/admin/billing'),
        ...having(isOverLimit, 'limit', 'tag-info', g => `${g.active_members} members, limit ${g.member_limit}`, '/admin/gyms'),
    ]
}
console.assert((() => {
    const gym = { can_write: true, active_members: 10, member_limit: 150, trial_ends_at: '2026-01-01T00:00:00Z' }
    const gyms = [
        { ...gym, billing_status: 'active', billing_interval: 'monthly' },
        { ...gym, can_write: false, active_members: 200 },
        { ...gym, on_trial: true, trial_days_left: 3 },
        { ...gym, billing_exempt: true },
    ]
    const k = gymKpis(gyms)
    return k.paid === 1 && k.readOnly === 1 && k.trial === 1 && k.trialEnding === 1 && k.free === 1 && k.due === 0
        && k.paidAfterTrialPct === 50 && k.activeMembers === 230 && k.overLimit === 1 && gymKpis([]).paidAfterTrialPct === null
        && k.mrr === FORGE_PRICES.monthly && gymKpis([]).mrr === 0 && gymKpis([{ ...gym, billing_status: 'active' }]).mrr === null
        && gymAlerts(gyms).map(a => a.label).join() === 'Read-only until it pays,Trial ends in 3 days,200 members, limit 150'
})(), 'gymKpis and gymAlerts')
