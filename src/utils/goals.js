import { addDaysISO } from './reports'
import { parseLocalDate, todayISO, toISODate } from './helpers'

// Weekly goal: active days (a check-in or a completed workout) in a Monday-to-Sunday week.
// The same rules are in points_ledger() in supabase/schema.sql.
export const DEFAULT_WEEKLY_GOAL = 3
export const WEEKLY_GOAL_CHOICES = [2, 3, 4, 5]

export const mondayOf = iso => addDaysISO(iso, -((parseLocalDate(iso).getDay() + 6) % 7))

// Members can save any value as completedAt, and a bad one must not stop the whole gym from loading
const isDateText = at => typeof at === 'string' && !Number.isNaN(Date.parse(at))

// Workouts repeat every week, so an exercise ticked before this Monday is to do again
export const clearOldTicks = (exercises, today = todayISO()) => exercises.map(e =>
    e.completed && !(isDateText(e.completedAt) && toISODate(new Date(e.completedAt)) >= mondayOf(today))
        ? { ...e, completed: false, completedAt: null }
        : e)

export function goalForWeek(weeklyGoals, memberId, week) {
    const set = weeklyGoals.filter(g => g.memberId === memberId && g.weekStart <= week)
    return set.length ? set.reduce((a, b) => (b.weekStart > a.weekStart ? b : a)).goal : DEFAULT_WEEKLY_GOAL
}

export function activeDays(memberId, attendance, workoutLogs) {
    return [...new Set([
        ...attendance.filter(r => r.memberId === memberId && r.date).map(r => r.date),
        ...workoutLogs.filter(l => l.memberId === memberId && l.logDate).map(l => l.logDate),
    ])].sort()
}

/* Streak = weeks in a row with the goal met. One missed week per calendar month is forgiven (a freeze): it keeps
 * the streak but doesn't add to it. This week only counts once its goal is met. */
export function weeklyProgress(memberId, { clientAttendance, workoutLogs, weeklyGoals }, today = todayISO()) {
    const days = activeDays(memberId, clientAttendance, workoutLogs).filter(d => d <= today)
    const perWeek = new Map()
    days.forEach(d => perWeek.set(mondayOf(d), (perWeek.get(mondayOf(d)) || 0) + 1))
    const thisWeek = mondayOf(today)
    let streak = 0, best = 0
    const frozenMonths = new Set()
    for (let week = days.length ? mondayOf(days[0]) : thisWeek; week <= thisWeek; week = addDaysISO(week, 7)) {
        if ((perWeek.get(week) || 0) >= goalForWeek(weeklyGoals, memberId, week)) {
            streak += 1
            best = Math.max(best, streak)
        } else if (week < thisWeek && streak > 0) {
            if (frozenMonths.has(week.slice(0, 7))) streak = 0
            else frozenMonths.add(week.slice(0, 7))
        }
    }
    return {
        done: perWeek.get(thisWeek) || 0,
        goal: goalForWeek(weeklyGoals, memberId, thisWeek),
        nextGoal: goalForWeek(weeklyGoals, memberId, addDaysISO(thisWeek, 7)),
        streak, best,
        freezeLeft: !frozenMonths.has(today.slice(0, 7)),
        lastActive: days[days.length - 1] || '',
    }
}

// Demo mode only: the signed-in member's points by the database's rules, without referrals
export function localPoints(memberId, { clientAttendance, workoutLogs, weeklyGoals, challenges, challengeParticipants }, today = todayISO()) {
    const month = today.slice(0, 7)
    const seenInWeek = new Map()
    let previous = '', total = 0
    for (const day of activeDays(memberId, clientAttendance, workoutLogs)) {
        const week = mondayOf(day)
        seenInWeek.set(week, (seenInWeek.get(week) || 0) + 1)
        const checkin = clientAttendance.some(r => r.memberId === memberId && r.date === day) ? 20 : 0
        const workouts = workoutLogs.filter(l => l.memberId === memberId && l.logDate === day).length * 30
        const earned = Math.min(100, checkin + workouts)
            + (seenInWeek.get(week) === goalForWeek(weeklyGoals, memberId, week) ? 100 : 0)
            + (previous && addDaysISO(previous, 7) <= day ? 50 : 0)
        previous = day
        if (day.startsWith(month)) total += earned
    }
    for (const p of challengeParticipants.filter(x => x.memberId === memberId)) {
        const ch = challenges.find(c => c.id === p.challengeId)
        if (ch) total += (p.completedAt ? ch.rewardPoints : 0) + (p.silverAt ? ch.silverPoints : 0) + (p.goldAt ? ch.goldPoints : 0)
    }
    return { month: total, lifetime: total }
}

/* The one message worth showing a member today, or null. daysAway counts from the last active day (or joining). */
export function pickNudge({ daysAway, done, goal }, today = todayISO()) {
    if (daysAway >= 10) return { key: 'comeback', title: 'Welcome back', text: `It's been ${daysAway} days. Your next visit earns a 50-point comeback bonus.` }
    if (daysAway >= 5) return { key: 'away', title: 'We miss you', text: `It's been ${daysAway} days since your last session. Even a short visit counts.` }
    const needed = goal - done
    const daysLeft = 7 - ((parseLocalDate(today).getDay() + 6) % 7) - (daysAway === 0 ? 1 : 0) // today counts unless already used
    if (needed > 0 && daysLeft >= needed && daysLeft - needed <= 1) {
        return { key: 'goal', title: 'Your weekly goal is close', text: `${needed} more session${needed === 1 ? '' : 's'} by Sunday to meet your goal and earn 100 points.` }
    }
    return null
}

if (import.meta.env?.DEV) {
    const visits = (...dates) => dates.map(date => ({ memberId: 'm', date }))
    const data = (attendance, extra) => ({ clientAttendance: attendance, workoutLogs: [], weeklyGoals: [{ memberId: 'm', weekStart: '2026-01-05', goal: 2 }], challenges: [], challengeParticipants: [], ...extra })
    // Weeks from 1 Jun 2026 (Monday): met, missed (June's freeze), met, missed (June again: broken), met, this week open
    const p = weeklyProgress('m', data(visits('2026-06-01', '2026-06-02', '2026-06-15', '2026-06-16', '2026-06-29', '2026-06-30', '2026-07-06')), '2026-07-07')
    console.assert(p.streak === 1 && p.best === 2 && p.done === 1 && p.freezeLeft, 'weeklyProgress', p)
    console.assert(mondayOf('2026-06-07') === '2026-06-01' && mondayOf('2026-06-08') === '2026-06-08', 'mondayOf')
    const at = (...d) => ({ completed: true, completedAt: new Date(...d).toISOString() })
    console.assert(clearOldTicks([at(2026, 5, 7, 23, 59), at(2026, 5, 8, 0, 1), { completed: true }, { completed: true, completedAt: { toString: 1, valueOf: 1 } }], '2026-06-14').map(e => e.completed).join() === 'false,true,false,false', 'clearOldTicks')
    // 10 days away (+50), then two visits meeting a goal of 2 (+100), one with 4 workouts (capped at 100)
    const pts = localPoints('m', data(visits('2026-05-29', '2026-06-08', '2026-06-09'), { workoutLogs: Array.from({ length: 4 }, () => ({ memberId: 'm', logDate: '2026-06-09' })) }), '2026-06-10')
    console.assert(pts.month === 20 + 50 + 100 + 100, 'localPoints', pts)
    console.assert(pickNudge({ daysAway: 12, done: 0, goal: 3 }).key === 'comeback' && pickNudge({ daysAway: 6, done: 0, goal: 3 }).key === 'away'
        && pickNudge({ daysAway: 2, done: 1, goal: 3 }, '2026-06-05').key === 'goal' && pickNudge({ daysAway: 1, done: 0, goal: 3 }, '2026-06-01') === null, 'pickNudge')
}
