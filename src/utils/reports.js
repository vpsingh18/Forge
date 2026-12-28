import { computeMemberStatus, computeRenewalStats, daysUntil, getMemberPendingAmount, lastCompletedRenewalMonth, parseLocalDate, RENEWAL_GRACE_DAYS, resolveMemberPlan, todayISO, toISODate } from './helpers'
import { analyzeTrends, mapGoalToEnum } from './trendEngine'

// Definitions shared by every report: an active member has an unexpired membership; churn is not renewing
// within the 15-day grace period, counted in the month the renewal was due (computeRenewalStats).

export function addDaysISO(iso, days) {
    const d = parseLocalDate(iso)
    d.setDate(d.getDate() + days)
    return toISODate(d)
}

const isActive = m => computeMemberStatus(m.expiryDate, m.status) !== 'expired'
const localDay = iso => (iso ? toISODate(new Date(iso)) : '')
// When a member first joined the gym: before Forge if the owner recorded it, else the day they were added
export const joinedOn = m => m.originalJoinDate || localDay(m.createdAt)
const daysBetween = (from, to) => Math.round((parseLocalDate(to) - parseLocalDate(from)) / 86400000)
const pct = (part, whole) => (whole ? Math.round(part / whole * 100) : null)
const planPrice = (m, settings) => Number(resolveMemberPlan(m, settings)?.price) || 0

// memberId -> Set of distinct visit days
export function visitsByMember(attendance) {
    const map = new Map()
    for (const r of attendance) {
        if (!r.memberId || !r.date) continue
        if (!map.has(r.memberId)) map.set(r.memberId, new Set())
        map.get(r.memberId).add(r.date)
    }
    return map
}

/* Active members with visit figures. Someone who has never checked in counts from the day they were added.
 * At risk: expiring within 30 days with visits down 50%+ (last 14 days vs the 14 before), or 10+ days without a visit. */
export function memberActivity(members, attendance, today = todayISO()) {
    const visits = visitsByMember(attendance)
    const recentFrom = addDaysISO(today, -13)
    const previousFrom = addDaysISO(today, -27)
    return members.filter(isActive).map(m => {
        const days = [...(visits.get(m.id) || [])].filter(d => d <= today)
        const lastVisit = days.reduce((a, b) => (b > a ? b : a), '')
        const since = lastVisit || localDay(m.createdAt) || m.joinDate
        const daysAway = since ? Math.max(0, daysBetween(since, today)) : 0
        const recent = days.filter(d => d >= recentFrom).length
        const previous = days.filter(d => d >= previousFrom && d < recentFrom).length
        const daysToExpiry = m.expiryDate ? daysUntil(m.expiryDate) : null
        const fading = daysToExpiry != null && daysToExpiry <= 30 && previous > 0 && recent <= previous / 2
        const reasons = [
            ...(daysAway >= 10 ? [`No visit for ${daysAway} days`] : []),
            ...(fading ? [`Visits down from ${previous} to ${recent}, expires in ${daysToExpiry} days`] : []),
        ]
        return { ...m, lastVisit, daysAway, recent, previous, daysToExpiry, visits28: recent + previous, atRisk: reasons.length > 0, reason: reasons.join('; ') }
    })
}

// Visit-based figures mean nothing until a gym records check-ins: any in the last 30 days counts as in use
export const usesCheckIns = (attendance, today = todayISO()) => attendance.some(r => r.date >= addDaysISO(today, -29))

export function expectedCollections(members, settings, days = 30) {
    return members
        .filter(m => m.expiryDate && daysUntil(m.expiryDate) >= 0 && daysUntil(m.expiryDate) <= days)
        .map(m => ({ ...m, expected: planPrice(m, settings) }))
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
}

// Unpaid part of each member's current plan period (plan price − discount − payments), oldest first
export function overdueDues(members, payments, settings, today = todayISO()) {
    return members
        .map(m => ({ ...m, due: getMemberPendingAmount(m, payments, settings), daysDue: m.joinDate ? daysBetween(m.joinDate, today) : 0 }))
        .filter(m => m.due > 0 && m.daysDue >= 0)
        .sort((a, b) => b.daysDue - a.daysDue)
}

// Check-ins today against the average for the same weekday over the last 4 weeks
export function todayVsUsual(attendance, today = todayISO()) {
    const countOn = day => new Set(attendance.filter(r => r.date === day).map(r => r.memberId)).size
    const usual = [7, 14, 21, 28].reduce((sum, n) => sum + countOn(addDaysISO(today, -n)), 0) / 4
    return { count: countOn(today), usual: Math.round(usual) }
}

const groupTotals = (rows, keyOf) => {
    const totals = new Map()
    for (const r of rows) {
        const key = keyOf(r)
        const t = totals.get(key) || { id: key, label: key, payments: 0, amount: 0 }
        t.payments += 1
        t.amount += r.amount
        totals.set(key, t)
    }
    return [...totals.values()].sort((a, b) => b.amount - a.amount)
}

// paymentHistory: buildPaymentHistory rows; from: first local day to include
export function revenueSplit(paymentHistory, from) {
    const rows = paymentHistory.filter(p => localDay(p.date) >= from)
    return {
        total: rows.reduce((s, p) => s + p.amount, 0),
        byPlan: groupTotals(rows, p => p.plan || 'No plan'),
        byMethod: groupTotals(rows, p => p.method),
        byType: groupTotals(rows, p => (p.type === 'pt' ? 'Personal training' : 'Membership')),
    }
}

function lastMonths(count, latest) {
    const [y, m] = latest.split('-').map(Number)
    return Array.from({ length: count }, (_, i) => toISODate(new Date(y, m - 1 - i, 1)).slice(0, 7))
}

// Joins, renewals and churn per month, newest first. churned is null until that month's grace period is over.
export function memberFlows(members, renewals, today = todayISO(), months = 6) {
    const completed = lastCompletedRenewalMonth(today)
    return lastMonths(months, today.slice(0, 7)).map(month => {
        const stats = computeRenewalStats(renewals, members, month)
        return {
            id: month,
            month,
            joined: members.filter(m => joinedOn(m).startsWith(month)).length,
            renewed: stats.renewed,
            churned: month <= completed ? stats.due - stats.renewed : null,
        }
    })
}

// Renewal rate per group over the last 6 months whose grace period has passed
export function renewalRates(groups, members, renewals, today = todayISO()) {
    const months = lastMonths(6, lastCompletedRenewalMonth(today))
    return groups.map(g => {
        const own = members.filter(g.hasMember)
        const ownRenewals = renewals.filter(g.hasRenewal)
        const totals = months.map(month => computeRenewalStats(ownRenewals, own, month))
        const due = totals.reduce((s, t) => s + t.due, 0)
        const renewed = totals.reduce((s, t) => s + t.renewed, 0)
        return { id: g.id, label: g.label, due, renewed, rate: pct(renewed, due) }
    })
}

export function averageTenureMonths(members, today = todayISO()) {
    const active = members.filter(m => isActive(m) && joinedOn(m))
    if (!active.length) return null
    return Math.round(active.reduce((s, m) => s + daysBetween(joinedOn(m), today), 0) / active.length / 30 * 10) / 10
}

// Active members by average visits a week over the last 4 weeks
export function visitFrequency(activity) {
    const bands = [['None', v => v === 0], ['Under 1', v => v > 0 && v < 1], ['1 to 2', v => v >= 1 && v < 3], ['3 to 4', v => v >= 3 && v < 5], ['5 or more', v => v >= 5]]
    return bands.map(([label, test]) => {
        const count = activity.filter(m => test(m.visits28 / 4)).length
        return { id: label, label, count, share: pct(count, activity.length) }
    })
}

// Average distinct members per weekday (Mon first) over the last 4 full weeks before today
export function footfallByWeekday(attendance, today = todayISO()) {
    const byDay = new Map()
    for (const r of attendance) {
        if (!byDay.has(r.date)) byDay.set(r.date, new Set())
        byDay.get(r.date).add(r.memberId)
    }
    const totals = [0, 0, 0, 0, 0, 0, 0]
    for (let n = 1; n <= 28; n++) {
        const day = addDaysISO(today, -n)
        totals[(parseLocalDate(day).getDay() + 6) % 7] += byDay.get(day)?.size || 0
    }
    return ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((label, i) => ({ id: label, label, average: Math.round(totals[i] / 4 * 10) / 10 }))
}

// Sessions dated in the last 30 days, plus how many of a trainer's clients are still active
export function trainerReport(trainer, { members, sessions, payments }, today = todayISO()) {
    const from = addDaysISO(today, -29)
    const clients = members.filter(m => m.trainerId === trainer.id)
    const own = sessions.filter(s => s.trainerId === trainer.id && s.date >= from && s.date <= today)
    const count = status => own.filter(s => s.status === status).length
    const ptIds = new Set(clients.filter(m => m.membershipType === 'pt').map(m => m.id))
    return {
        id: trainer.id,
        name: trainer.name,
        clients: clients.length,
        retention: pct(clients.filter(isActive).length, clients.length),
        booked: own.length,
        completed: count('Completed'),
        cancelled: count('Cancelled'),
        noShow: count('No-show'),
        ptRevenue: (payments || []).filter(p => ptIds.has(p.memberId) && localDay(p.paidAt) >= from).reduce((s, p) => s + p.amount, 0),
    }
}

// Lapsed members worth a call: grace period over, expired within the last 6 months, most recent first
export function winBack(members) {
    return members
        .map(m => ({ ...m, daysLapsed: m.expiryDate ? -daysUntil(m.expiryDate) : 0 }))
        .filter(m => m.daysLapsed > RENEWAL_GRACE_DAYS && m.daysLapsed <= 180)
        .sort((a, b) => a.daysLapsed - b.daysLapsed)
}

// Members added 60 to 240 days ago, and how many had stopped visiting by their second month (days 31-60).
// Members who joined before their gym used Forge are left out: their first two months aren't recorded here.
export function earlyDropOff(members, attendance, today = todayISO()) {
    const visits = visitsByMember(attendance)
    const cohort = members.filter(m => {
        if (m.imported || joinedOn(m) < localDay(m.createdAt)) return false
        const age = m.createdAt ? daysBetween(localDay(m.createdAt), today) : 0
        return age >= 60 && age <= 240
    })
    const dropped = cohort.filter(m => {
        const joined = localDay(m.createdAt)
        return ![...(visits.get(m.id) || [])].some(d => d >= addDaysISO(joined, 30) && d < addDaysISO(joined, 60))
    }).length
    return { cohort: cohort.length, dropped, share: pct(dropped, cohort.length) }
}

// Breaks of 10+ days that reached their 10th day in the last 90 days, and how many ended with another visit
export function comebacks(members, attendance, today = todayISO()) {
    const from = addDaysISO(today, -89)
    const visits = visitsByMember(attendance)
    let breaks = 0, returned = 0
    for (const m of members) {
        const days = [...(visits.get(m.id) || [])].filter(d => d <= today).sort()
        days.forEach((day, i) => {
            const tenth = addDaysISO(day, 10)
            const next = days[i + 1]
            if (tenth < from || tenth > today || (next && next < tenth)) return
            breaks += 1
            if (next) returned += 1
        })
    }
    return { breaks, returned, share: pct(returned, breaks) }
}

const round2 = n => Math.round(n * 100) / 100

// Payments per month with their GST part, newest first. Recorded amounts either contain GST or are before GST.
// shortcut: today's rate and setting apply to every month, keep a rate history if a gym's rate changes mid-year.
export function gstByMonth(payments, { gstRate, pricesIncludeGst }, today = todayISO(), months = 12) {
    const rate = Number(gstRate) / 100
    return lastMonths(months, today.slice(0, 7)).map(month => {
        const received = payments.filter(p => localDay(p.paidAt).startsWith(month)).reduce((s, p) => s + p.amount, 0)
        const taxable = round2(pricesIncludeGst ? received / (1 + rate) : received)
        const gst = round2(pricesIncludeGst ? received - taxable : received * rate)
        return { id: month, month, taxable, gst, total: round2(taxable + gst) }
    })
}

// Renewals in the last 90 days by members who had been sent a reminder in the 45 days before
export function renewalsSaved(renewals, reminders, members, settings, today = todayISO()) {
    const from = addDaysISO(today, -89)
    return renewals.filter(r => localDay(r.renewedAt) >= from).flatMap(r => {
        const reminder = reminders.find(x => x.memberId === r.memberId && x.sentAt <= r.renewedAt && localDay(x.sentAt) >= addDaysISO(localDay(r.renewedAt), -45))
        if (!reminder) return []
        return [{
            id: r.id,
            name: members.find(m => m.id === r.memberId)?.name || '—',
            remindedOn: localDay(reminder.sentAt),
            renewedOn: localDay(r.renewedAt),
            value: Number(resolveMemberPlan({ planId: r.newPlanId }, settings)?.price) || 0,
        }]
    })
}

// What shows that a goal is being reached: muscle for Strength, body fat for General Fitness, weight for the others
const GOAL_METRIC = { HYPERTROPHY: 'muscleMass', RECOMPOSITION: 'bodyFat' }

// Clients whose measurement moved the way their goal needs, first progress log that has it against the latest
export function trainerOutcomes(trainer, members, progressLogs) {
    const results = members.filter(m => m.trainerId === trainer.id).flatMap(m => {
        const goal = mapGoalToEnum(m.goal)
        const metric = GOAL_METRIC[goal] || 'weight'
        const logs = (progressLogs.find(p => p.memberId === m.id)?.logs || []).filter(l => l[metric] != null)
        return logs.length < 2 ? [] : [analyzeTrends(logs[logs.length - 1], logs[0], goal).metrics[metric].sentiment === 'POSITIVE']
    })
    const improved = results.filter(Boolean).length
    return { id: trainer.id, name: trainer.name, measured: results.length, improved, share: pct(improved, results.length) }
}

// Members who reached their goal in the last full week. isMet(member, weekStart) comes from the weekly goal rules.
export function engagement(members, workoutLogs, participants, challenges, isMet, today = todayISO()) {
    const active = members.filter(isActive)
    const from = addDaysISO(today, -29)
    const logged = new Set(workoutLogs.filter(l => l.logDate >= from).map(l => l.memberId))
    const lastMonday = addDaysISO(today, -((parseLocalDate(today).getDay() + 6) % 7) - 7)
    const tiered = field => {
        const ids = new Set(challenges.filter(c => c[field]).map(c => c.id))
        return participants.filter(p => ids.has(p.challengeId))
    }
    const silver = tiered('targetSilver'), gold = tiered('targetGold')
    const row = (id, label, count, of) => ({ id, label, count, of, share: pct(count, of) })
    return [
        row('app', 'Active members with an app login', active.filter(m => m.profileId).length, active.length),
        row('logging', 'Active members who logged a workout in the last 30 days', active.filter(m => logged.has(m.id)).length, active.length),
        row('goal', 'Active members who met their weekly goal last week', active.filter(m => isMet(m, lastMonday)).length, active.length),
        row('challenges', 'Challenge entries completed (Bronze or only target)', participants.filter(p => p.completedAt).length, participants.length),
        row('silver', 'Tiered challenge entries that reached Silver', silver.filter(p => p.silverAt).length, silver.length),
        row('gold', 'Tiered challenge entries that reached Gold', gold.filter(p => p.goldAt).length, gold.length),
    ]
}

if (import.meta.env?.DEV) {
    const T = '2026-06-30'
    const far = '2999-01-01'
    const soon = addDaysISO(todayISO(), 20) // expiry is always judged against the real clock
    const visit = (memberId, n) => ({ memberId, date: addDaysISO(T, -n) })
    const act = memberActivity(
        [{ id: 'new', expiryDate: far, createdAt: '2026-06-28T10:00:00' }, { id: 'gone', expiryDate: far, createdAt: '2026-01-01T10:00:00' },
            { id: 'fade', expiryDate: soon }, { id: 'ok', expiryDate: far }, { id: 'old', expiryDate: '2020-01-01' }],
        [visit('gone', 10), visit('fade', 1), visit('fade', 15), visit('fade', 16), visit('ok', 1), visit('ok', 15), visit('ok', 16)], T)
    console.assert(act.map(m => `${m.id}${m.atRisk ? '!' : ''}`).join() === 'new,gone!,fade!,ok', 'memberActivity', act)
    console.assert(todayVsUsual([visit('a', 0), visit('a', 7), visit('b', 7), visit('a', 14), visit('b', 14)], T).usual === 1, 'todayVsUsual')
    const f = memberFlows([{ id: 'a', createdAt: '2026-04-02T10:00:00', expiryDate: '2026-04-30' }], [], '2026-06-30', 3)
    console.assert(f.map(r => `${r.joined}/${r.churned}`).join() === '0/null,0/0,1/1', 'memberFlows', f)
    const early = earlyDropOff([{ id: 'a', createdAt: '2026-04-01T10:00:00' }, { id: 'b', createdAt: '2026-04-01T10:00:00' }, { id: 'c', createdAt: '2026-06-20T10:00:00' }],
        [{ memberId: 'a', date: '2026-05-10' }, { memberId: 'b', date: '2026-04-05' }], T)
    console.assert(early.cohort === 2 && early.dropped === 1, 'earlyDropOff', early)
    const old = { id: 'o', createdAt: '2026-04-01T10:00:00', originalJoinDate: '2025-06-30', expiryDate: far }
    console.assert(earlyDropOff([old, { ...old, originalJoinDate: '', imported: true }], [], T).cohort === 0 && averageTenureMonths([old], T) === 12.2
        && memberFlows([old], [], T, 3).every(r => r.joined === 0), 'originalJoinDate')
    const paid = [{ amount: 1180, paidAt: '2026-06-10T10:00:00' }]
    const incl = gstByMonth(paid, { gstRate: '18', pricesIncludeGst: true }, T)[0], excl = gstByMonth(paid, { gstRate: '5', pricesIncludeGst: false }, T)[0]
    console.assert(incl.taxable === 1000 && incl.gst === 180 && excl.taxable === 1180 && excl.gst === 59 && excl.total === 1239, 'gstByMonth')
    console.assert(winBack([{ id: 'grace', expiryDate: addDaysISO(todayISO(), -15) }, { id: 'lapsed', expiryDate: addDaysISO(todayISO(), -16) }]).map(m => m.id).join() === 'lapsed', 'winBack')
    const back = comebacks([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [{ memberId: 'a', date: '2026-06-01' }, { memberId: 'a', date: '2026-06-11' }, { memberId: 'b', date: '2026-06-20' }, { memberId: 'c', date: '2026-06-21' }], T)
    console.assert(usesCheckIns([{ date: '2026-06-01' }], '2026-06-30') && !usesCheckIns([{ date: '2026-06-01' }], '2026-07-01'), 'usesCheckIns')
    console.assert(back.breaks === 3 && back.returned === 1, 'comebacks', back) // a returned, a and b are away now, c only 9 days
    const saved = renewalsSaved([{ id: 'r', memberId: 'a', renewedAt: '2026-06-20T10:00:00Z', newPlanId: '' }, { id: 's', memberId: 'b', renewedAt: '2026-06-20T10:00:00Z', newPlanId: '' }],
        [{ memberId: 'a', sentAt: '2026-06-10T10:00:00Z' }, { memberId: 'b', sentAt: '2026-06-25T10:00:00Z' }], [], {}, T)
    console.assert(saved.map(r => r.id).join() === 'r', 'renewalsSaved', saved)
    const outcome = (goal, ...logs) => { const o = trainerOutcomes({ id: 't' }, [{ id: 'm', trainerId: 't', goal }], [{ memberId: 'm', logs }]); return `${o.improved}/${o.measured}` }
    const before = { weight: 80, muscleMass: 35, bodyFat: 25 }
    console.assert([
        outcome('Strength', before, { ...before, muscleMass: 37 }), outcome('Strength', before, { ...before, weight: 85 }),
        outcome('General Fitness', before, { ...before, bodyFat: 22 }), outcome('General Fitness', before, { ...before, weight: 75, bodyFat: 27 }),
        outcome('General Fitness', { weight: 80 }, before), outcome('Weight Loss', before, { ...before, weight: 76 }), outcome('Muscle Gain', before, { ...before, weight: 76 }),
    ].join() === '1/1,0/1,1/1,0/1,0/0,1/1,0/1', 'trainerOutcomes')
    console.assert(footfallByWeekday([visit('a', 1), visit('b', 1), visit('a', 8)], T)[0].average === 0.8, 'footfallByWeekday')
}
