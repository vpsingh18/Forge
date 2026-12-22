import { parseLocalDate, todayISO, toISODate } from './helpers'

export const MEMBER_GOALS = ['Muscle Gain', 'Weight Loss', 'Strength', 'General Fitness', 'Flexibility', 'Stamina', 'Toning']

export const LEAD_SOURCES = {
    walk_in: 'Walk-in', referral: 'Referral', instagram: 'Instagram', call: 'Phone call', website: 'Website', other: 'Other',
}

export const LEAD_STATUSES = {
    new: { label: 'New', tag: 'tag-info' },
    contacted: { label: 'Contacted', tag: 'tag-warning' },
    trial_booked: { label: 'Trial booked', tag: 'tag-warning' },
    trial_done: { label: 'Trial done', tag: 'tag-warning' },
    ready: { label: 'Ready to join', tag: 'tag-success' },
    converted: { label: 'Converted', tag: 'tag-success' },
    lost: { label: 'Lost', tag: 'tag-danger' },
}

export const LOST_REASONS = { price: 'Price', timing: 'Timing', distance: 'Distance', other: 'Other' }

const digits = phone => String(phone || '').replace(/\D/g, '')

// Same rule as leads.phone_key in the database: the last 10 digits identify a phone number
export const phoneKey = phone => digits(phone).slice(-10)

// Opens a chat; nothing is sent automatically. A bare 10-digit number is taken as Indian.
export function whatsappUrl(phone, text = '') {
    const number = digits(phone).replace(/^0+/, '')
    return `https://wa.me/${number.length === 10 ? `91${number}` : number}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

export const isOpenLead = lead => lead.status !== 'converted' && lead.status !== 'lost'

export function dueFollowUps(leads, today = todayISO()) {
    return leads
        .filter(l => isOpenLead(l) && l.nextFollowUp && l.nextFollowUp <= today)
        .sort((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp))
}

const pct = (part, whole) => (whole ? Math.round(part / whole * 100) : null)

export function computeLeadReport(leads) {
    const hadTrial = l => Boolean(l.trialDate) || l.status === 'trial_booked' || l.status === 'trial_done'
    const converted = leads.filter(l => l.status === 'converted')
    const trials = leads.filter(hadTrial)
    const contacted = leads.filter(l => l.lastContactedAt || hadTrial(l) || ['contacted', 'ready', 'converted'].includes(l.status))
    const days = converted.filter(l => l.convertedAt && l.createdAt).map(l =>
        Math.round((parseLocalDate(toISODate(new Date(l.convertedAt))) - parseLocalDate(toISODate(new Date(l.createdAt)))) / 86400000))
    return {
        funnel: { enquiries: leads.length, contacted: contacted.length, trials: trials.length, converted: converted.length },
        trialConversion: pct(trials.filter(l => l.status === 'converted').length, trials.length),
        avgDaysToConvert: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
        bySource: Object.keys(LEAD_SOURCES).map(source => {
            const own = leads.filter(l => l.source === source)
            const won = own.filter(l => l.status === 'converted').length
            return { id: source, label: LEAD_SOURCES[source], total: own.length, converted: won, rate: pct(won, own.length) }
        }).filter(r => r.total > 0).sort((a, b) => b.total - a.total),
        lostReasons: Object.keys(LOST_REASONS).map(reason => ({
            id: reason, label: LOST_REASONS[reason], count: leads.filter(l => l.status === 'lost' && l.lostReason === reason).length,
        })).filter(r => r.count > 0).sort((a, b) => b.count - a.count),
    }
}

console.assert(phoneKey('+91 98111 22334') === phoneKey('098111-22334'), 'phoneKey')
console.assert(whatsappUrl('098111 22334') === 'https://wa.me/919811122334' && whatsappUrl('+91 98111 22334') === 'https://wa.me/919811122334', 'whatsappUrl')
{
    const r = computeLeadReport([
        { source: 'call', status: 'converted', trialDate: '2026-01-02', createdAt: '2026-01-01T10:00:00', convertedAt: '2026-01-05T09:00:00' },
        { source: 'call', status: 'lost', lostReason: 'price' },
        { source: 'walk_in', status: 'trial_done' },
    ])
    console.assert(r.trialConversion === 50 && r.avgDaysToConvert === 4 && r.bySource[0].rate === 50 && r.funnel.contacted === 2 && r.lostReasons[0].count === 1, 'computeLeadReport')
}
