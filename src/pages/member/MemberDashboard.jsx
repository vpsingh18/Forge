import { useState } from 'react'
import { Star, MessageSquare, CalendarDays, Clock } from 'lucide-react'
import Modal from '../../components/Modal'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, Avatar, EmptyState, FormField, FormActions } from '../../components/ui'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import StatCard from '../../components/StatCard'
import { getInitials, formatDate, daysUntil, findCurrentMember, computeMemberStatus, todayISO, isTrainerRatingDue, timeToMinutes, formatTime12, sessionDisplay, getTimeframeRange } from '../../utils/helpers'
import { analyzeTrends, mapGoalToEnum } from '../../utils/trendEngine'
import { localPoints, weeklyProgress } from '../../utils/goals'
import ProgressRing from '../../components/ProgressRing'
import WeeklyGoalSelect from '../../components/WeeklyGoalSelect'
import MemberNudge from './MemberNudge'
import ReferFriend from './ReferFriend'
import './MemberDashboard.css'

// One line per day, rotating through the list
const MOTIVATION = [
    'Small steps every day add up to big results.',
    'Discipline beats motivation. Show up anyway.',
    'The only bad workout is the one you skipped.',
    'Strong today, stronger tomorrow.',
    'Progress, not perfection.',
    'Your body can do it. Convince your mind.',
    'Sweat now, shine later.',
    'Consistency is your superpower.',
    'One more rep. One more day. One step closer.',
    'Train hard, recover well, repeat.',
    'You are one workout away from a better mood.',
    'Make yourself proud today.',
    'Every rep counts. Every day counts.',
    'Fall in love with the process.',
]

function greetingFor(hour) {
    if (hour >= 5 && hour < 12) return 'Good morning'
    if (hour >= 12 && hour < 17) return 'Good afternoon'
    if (hour >= 17 && hour < 21) return 'Good evening'
    return 'Good night'
}

const RATE_LATER_KEY = 'forge-rate-later'
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

export default function MemberDashboard() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const navigate = useNavigate()

    // ── Get current member from state ──
    const memberData = findCurrentMember(state.members, user)
    const weekday = new Date().toLocaleDateString('en-US', { weekday: 'long' }) // workouts store the day as 'Monday'
    const todayWorkout = state.workouts.find(w => w.memberId === memberData?.id && w.day === weekday)
    const totalExercises = todayWorkout?.exercises.length || 0
    const completedExercises = todayWorkout?.exercises.filter(e => e.completed).length || 0

    // ── Computed KPIs from actual member data ──
    const workoutsThisMonth = memberData?.totalWorkouts || 0
    const memberWeight = memberData?.weight || 0
    const memberStatus = computeMemberStatus(memberData?.expiryDate, memberData?.status)
    const expiryDate = memberData?.expiryDate || ''
    const daysLeft = expiryDate ? daysUntil(expiryDate) : 0

    // ── Get assigned trainer info ──
    const myTrainer = memberData?.trainerId ? state.trainers.find(t => t.id === memberData.trainerId) : null
    const myRating = myTrainer ? (state.trainerRatings || []).find(r => r.trainerId === myTrainer.id && r.memberId === memberData.id) : null

    // Monthly "Rate your trainer" popup: rating + feedback are both required.
    // "Later" hides it for the rest of this browser session; it returns on the next visit until rated.
    const ratingDue = !!myTrainer && isTrainerRatingDue(memberData?.joinDate, myRating?.updatedAt)
    const rateKey = `${memberData?.id}:${myTrainer?.id}`
    const [rateLaterKey, setRateLaterKey] = useState(() => sessionStorage.getItem(RATE_LATER_KEY))
    const [stars, setStars] = useState(0)
    const [comment, setComment] = useState('')
    const rateOpen = ratingDue && rateLaterKey !== rateKey
    function rateLater() {
        sessionStorage.setItem(RATE_LATER_KEY, rateKey)
        setRateLaterKey(rateKey)
    }
    function saveRating() {
        if (!stars || !comment.trim()) return
        dispatch({ type: 'RATE_TRAINER', payload: { trainerId: myTrainer.id, memberId: memberData.id, rating: stars, comment: comment.trim() } })
        setStars(0)
        setComment('')
    }

    // ── Dynamic attendance days from clientAttendance ──
    const today = todayISO()
    const thisMonthPrefix = today.slice(0, 7)
    const [calYear, calMonth] = today.split('-').map(Number)
    const calBlanks = (new Date(calYear, calMonth - 1, 1).getDay() + 6) % 7 // Monday-first
    const calDays = Array.from({ length: new Date(calYear, calMonth, 0).getDate() }, (_, i) => i + 1)
    const gymDays = (state.clientAttendance || [])
        .filter(r => r.memberId === memberData?.id && r.date?.startsWith(thisMonthPrefix))
        .map(r => Number(r.date.split('-')[2]))
    const calToday = Number(today.split('-')[2])

    // Weekly goal, streak and points
    const [weekStart] = getTimeframeRange('This Week')
    const week = weeklyProgress(memberData?.id, state)
    const points = state.myPoints ?? localPoints(memberData?.id, state)
    const lastSeen = week.lastActive || (memberData?.createdAt ? new Date(memberData.createdAt).toLocaleDateString('en-CA') : '')
    const daysAway = lastSeen ? Math.max(0, -daysUntil(lastSeen)) : 0

    // kcal from completed workouts (saved per workout log): this week (Mon–today) vs all of last week
    const lastWeekStartDate = new Date(`${weekStart}T00:00:00`)
    lastWeekStartDate.setDate(lastWeekStartDate.getDate() - 7)
    const lastWeekStart = lastWeekStartDate.toLocaleDateString('en-CA')
    const myWorkoutLogs = (state.workoutLogs || []).filter(l => l.memberId === memberData?.id && l.logDate)
    const sumKcal = logs => logs.reduce((sum, l) => sum + (Number(l.kcal) || 0), 0)
    const kcalThisWeek = sumKcal(myWorkoutLogs.filter(l => l.logDate >= weekStart && l.logDate <= today))
    const kcalLastWeek = sumKcal(myWorkoutLogs.filter(l => l.logDate >= lastWeekStart && l.logDate < weekStart))

    // Goal progress: weight change from the first to the latest progress log, judged against the member's goal
    const myLogs = state.progressLogs.find(e => e.memberId === memberData?.id)?.logs ?? []
    const firstLog = myLogs[0]
    const latestLog = myLogs[myLogs.length - 1]
    const hasGoalTrend = myLogs.length >= 2 && firstLog.weight != null && latestLog.weight != null
    const weightChange = hasGoalTrend ? Number(latestLog.weight) - Number(firstLog.weight) : 0
    const goalSentiment = hasGoalTrend ? analyzeTrends(latestLog, firstLog, mapGoalToEnum(memberData?.goal)).metrics.weight.sentiment : null

    // Next PT session: first one in the PT Sessions page's "Upcoming" tab (same rule, sessionDisplay)
    const nextSession = (state.sessions || [])
        .filter(s => s.memberId === memberData?.id && sessionDisplay(s, today).group === 'upcoming')
        .sort((a, b) => a.date.localeCompare(b.date) || (timeToMinutes(a.timeFrom) ?? 0) - (timeToMinutes(b.timeFrom) ?? 0))[0] ?? null

    // Today's nutrition: plan targets vs meals ticked off on the Diet Plan page (same storage key as DietPlan.jsx)
    const dietPlan = state.diets.find(d => d.memberId === memberData?.id) ?? null
    const checkedMeals = (() => {
        try {
            return JSON.parse(localStorage.getItem(`forge_diet_checked_${memberData?.id || user?.id || 'guest'}_${todayISO()}`)) || {}
        } catch {
            return {}
        }
    })()
    const eaten = (dietPlan?.meals || []).filter(m => checkedMeals[m.id]).reduce((acc, meal) => {
        meal.items.forEach(item => {
            acc.calories += Number(item.calories) || 0
            acc.protein += Number(item.protein) || 0
            acc.carbs += Number(item.carbs) || 0
            acc.fat += Number(item.fat) || 0
        })
        return acc
    }, { calories: 0, protein: 0, carbs: 0, fat: 0 })
    const nowMins = new Date().getHours() * 60 + new Date().getMinutes()
    const nextMeal = (dietPlan?.meals || []).find(m => !checkedMeals[m.id] && (timeToMinutes(m.time) ?? 0) >= nowMins)
        ?? (dietPlan?.meals || []).find(m => !checkedMeals[m.id]) ?? null
    const todayLabel = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
    const greeting = greetingFor(new Date().getHours())
    const motivation = MOTIVATION[Math.floor(Date.parse(today) / 86400000) % MOTIVATION.length]

    // This month's points board: the listed members, first 5 here. Own rank is only sent for the top half.
    const pointsBoard = state.leaderboards.filter(r => r.board === 'points')
    const myRow = pointsBoard.find(r => r.isMe)
    const topFive = pointsBoard.filter(r => r.rank).slice(0, 5)
    const boardColors = ['#8B5CF6', '#EC4899', 'var(--accent)', '#EF4444', '#22C55E']

    return (
        <PageContainer>
            <PageHeader
                title={`${greeting},`}
                accentTitle={memberData?.name?.split(' ')[0]}
                subtitle={<>{todayLabel} · {memberData?.goal || 'Training'} · 🔥 {week.streak}-week streak<span className="md-motivation">“{motivation}”</span></>}
                actions={
                    <div className="md-membership">
                        <p className="ui-form-label">Membership Valid Until</p>
                        <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                            {expiryDate ? formatDate(expiryDate) : '—'}{' '}
                            {expiryDate && (
                                <span style={{ color: memberStatus === 'active' ? 'var(--success)' : memberStatus === 'expiring' ? 'var(--warning)' : 'var(--danger)' }}>
                                    {memberStatus === 'active' ? '✓ Active' : memberStatus === 'expiring' ? `⚠ ${daysLeft}d left` : '✕ Expired'}
                                </span>
                            )}
                        </p>
                    </div>
                }
            />

            {memberData && <MemberNudge key={memberData.id} memberId={memberData.id} daysAway={daysAway} done={week.done} goal={week.goal} />}

            {/* KPI Cards — computed from member data */}
            <StatGrid cols={4}>
                <StatCard
                    label="This Week"
                    value={`${week.done}/${week.goal}`}
                    trend={`🔥 ${week.streak}-week streak · Best: ${week.best}`}
                    trendDirection="none"
                    trendVariant="warning"
                    sub="Sessions towards your weekly goal"
                />
                <StatCard
                    label="Burned This Week"
                    value={`${kcalThisWeek.toLocaleString()} kcal`}
                    trend={`Last week: ${kcalLastWeek.toLocaleString()} kcal`}
                    trendDirection="none"
                    trendVariant={kcalLastWeek && kcalThisWeek >= kcalLastWeek ? 'success' : 'info'}
                    sub="Estimated from completed workouts"
                />
                <StatCard
                    label="Goal Progress"
                    value={hasGoalTrend ? `${weightChange > 0 ? '+' : ''}${weightChange.toFixed(1)}KG` : '—'}
                    trend={!hasGoalTrend ? 'No trend yet' : goalSentiment === 'POSITIVE' ? 'On track' : goalSentiment === 'NEGATIVE' ? 'Off track' : 'Steady'}
                    trendDirection="none"
                    trendVariant={goalSentiment === 'POSITIVE' ? 'success' : goalSentiment === 'NEGATIVE' ? 'danger' : 'info'}
                    sub={`Now ${memberWeight ? `${memberWeight}KG` : '—'} · ${hasGoalTrend ? `since ${formatDate(firstLog.date)}` : 'log progress to track'}`}
                />
                <StatCard
                    label="Points This Month"
                    value={points.month.toLocaleString()}
                    trend={myRow?.rank ? `#${myRow.rank} of ${myRow.total}` : myRow?.pointsToNext ? `${myRow.pointsToNext} pts to move up` : 'Every session counts'}
                    trendDirection="none"
                    trendVariant="warning"
                    sub={`${points.lifetime.toLocaleString()} all-time`}
                />
            </StatGrid>

            <div className="dash-row">
                {/* Today's Workout — exercise list scrolls; height follows the Attendance card */}
                <Card
                    className="fill-height"
                    title="Today's Workout"
                    headerActions={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/member/workout-log')}>Full Plan →</button>}
                >
                    {todayWorkout ? (
                        <>
                            <div className="md-workout-header">
                                <div className="md-day-badge">DAY {workoutsThisMonth + 1}</div>
                                <div style={{ flex: 1 }}>
                                    <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{memberData?.goal || 'Workout'} — {todayWorkout.exercises.length} exercises</p>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{totalExercises} exercises · ~50 min · {memberData?.membershipType === 'pt' ? 'PT Program' : 'Self-guided'}</p>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>PROGRESS</span>
                                    <p className="font-mono" style={{ fontWeight: 800, fontSize: 'var(--text-lg)' }}>{completedExercises}/{totalExercises}</p>
                                </div>
                            </div>

                            <div className="md-progress-bar" style={{ marginBottom: 'var(--space-4)' }}>
                                <div style={{ width: `${totalExercises > 0 ? (completedExercises / totalExercises * 100) : 0}%` }} />
                            </div>

                            <div className="scroll-area">
                                {todayWorkout.exercises.map((ex, i) => (
                                    <div key={ex.id} className={`md-exercise-row ${ex.completed ? 'md-ex-done' : i === completedExercises ? 'md-ex-current' : ''}`}>
                                        <div className={`md-ex-check ${ex.completed ? 'md-ex-checked' : ''}`}>
                                            {ex.completed ? '✓' : ''}
                                        </div>
                                        <span style={{ flex: 1, fontWeight: i === completedExercises && !ex.completed ? 700 : 400 }}>
                                            {i === completedExercises && !ex.completed ? `${ex.name} (Current)` : ex.name}
                                        </span>
                                        <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                            {ex.sets}×{ex.reps} · {ex.weight || '?'}kg
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </>
                    ) : (
                        <EmptyState variant="plain" compact style={{ flex: 1 }} description="No workout assigned for today. Check your workout plan!" />
                    )}
                </Card>

                {/* Attendance Calendar — this month, Monday first (same as the trainer dashboard) */}
                <Card
                    title="Attendance"
                    subtitle={new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
                    style={{ display: 'flex', flexDirection: 'column' }}
                    headerActions={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/member/attendance')}>Check in →</button>}
                >
                    <div className="md-cal-grid">
                        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="md-cal-label">{d}</span>)}
                        {Array.from({ length: calBlanks }, (_, i) => <span key={`b${i}`} />)}
                        {calDays.map(d => (
                            <div key={d} className={`md-cal-day ${gymDays.includes(d) ? 'md-cal-attended' : ''} ${d === calToday ? 'md-cal-today' : ''}`}>{d}</div>
                        ))}
                    </div>
                    <div className="md-cal-stats">
                        <div>
                            <span>Present</span>
                            <strong className="font-mono">{new Set(gymDays).size}<small> days</small></strong>
                        </div>
                        <div>
                            <span>Streak</span>
                            <strong className="font-mono">{week.streak}<small> weeks</small></strong>
                        </div>
                        <div>
                            <span>Workouts</span>
                            <strong className="font-mono">{workoutsThisMonth}<small> total</small></strong>
                        </div>
                    </div>
                </Card>
            </div>

            <div className="dash-row">
                <div className="md-side-stack">
                    <Card title="Weekly Goal" subtitle={week.done >= week.goal ? 'Goal met. Great week!' : `${plural(week.goal - week.done, 'more session')} by Sunday for 100 points`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-5)', flexWrap: 'wrap' }}>
                            <ProgressRing value={week.done} max={week.goal} size={88} strokeWidth={8} color={week.done >= week.goal ? 'var(--success)' : 'var(--accent)'} />
                            <div style={{ flex: 1, minWidth: 180 }}>
                                <p className="font-mono" style={{ fontWeight: 800, fontSize: 'var(--text-2xl)' }}>{week.done}<small style={{ color: 'var(--text-muted)' }}> / {week.goal}</small></p>
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginBottom: 'var(--space-2)' }}>
                                    {week.freezeLeft ? 'One missed week this month won’t break your streak' : 'This month’s streak freeze is used'}
                                </p>
                                <FormField label="From next Monday">
                                    <WeeklyGoalSelect memberId={memberData?.id} />
                                </FormField>
                            </div>
                        </div>
                    </Card>

                    <Card title="Leaderboard" headerActions={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/member/leaderboard')}>All boards →</button>}>
                        {topFive.map((r, i) => (
                            <div key={r.memberId || `hidden-${i}`} className={`md-lb-row ${r.isMe ? 'md-lb-you' : ''}`}>
                                <span style={{ fontWeight: 800, fontSize: 'var(--text-sm)', width: 16 }}>{r.rank}</span>
                                <Avatar initials={getInitials(r.name)} size="sm" style={{ background: boardColors[i], color: 'white' }} />
                                <span style={{ flex: 1, fontSize: 'var(--text-sm)', fontWeight: r.isMe ? 700 : 400 }}>
                                    {r.isMe ? `${r.name.split(' ')[0]} (You)` : r.memberId ? `${r.name.split(' ')[0]} ${r.name.split(' ').pop()[0]}.` : r.name}
                                </span>
                                <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--accent)', fontWeight: 700 }}>{r.score.toLocaleString()} pts</span>
                            </div>
                        ))}
                        {topFive.length === 0 && <EmptyState variant="plain" compact description="Nobody has points yet this month. Be the first!" />}
                    </Card>
                </div>

                <div className="md-side-stack">
                    {myTrainer && (
                        <Card title="Your Trainer">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                <Avatar name={myTrainer.name} size="md" />
                                <div style={{ minWidth: 0 }}>
                                    <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{myTrainer.name}</p>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                        {myTrainer.specialization} · ★ {myTrainer.rating ?? '—'}{myTrainer.ratingCount ? ` (${myTrainer.ratingCount})` : ''}
                                    </p>
                                </div>
                            </div>
                            <div className="md-info-tile">
                                <CalendarDays size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                                <div style={{ minWidth: 0 }}>
                                    <span>Next session</span>
                                    <p>
                                        {nextSession
                                            ? <>{nextSession.date === today ? 'Today' : formatDate(nextSession.date)} · {formatTime12(nextSession.timeFrom)}{nextSession.status === 'Pending' ? ' (pending)' : ''}</>
                                            : 'None booked'}
                                    </p>
                                </div>
                            </div>
                            <div className="md-card-actions">
                                <button className="btn btn-secondary btn-sm" onClick={() => navigate('/member/messages')}><MessageSquare size={13} /> Message</button>
                                <button className="btn btn-secondary btn-sm" onClick={() => navigate('/member/book')}><CalendarDays size={13} /> Sessions</button>
                            </div>
                        </Card>
                    )}

                    <Card title="Today's Nutrition" headerActions={<button className="btn btn-ghost btn-sm" onClick={() => navigate('/member/diet')}>Plan →</button>}>
                        {dietPlan ? (
                            <>
                                <div className="md-macros">
                                    {[
                                        { label: 'Calories', actual: eaten.calories, target: dietPlan.targetCalories, unit: 'kcal', color: 'var(--accent)' },
                                        { label: 'Protein', actual: eaten.protein, target: dietPlan.targetProtein, unit: 'g', color: 'var(--success)' },
                                        { label: 'Carbs', actual: eaten.carbs, target: dietPlan.targetCarbs, unit: 'g', color: 'var(--info)' },
                                        { label: 'Fat', actual: eaten.fat, target: dietPlan.targetFat, unit: 'g', color: 'var(--danger)' },
                                    ].map(m => (
                                        <div key={m.label}>
                                            <div className="md-macro-head">
                                                <span>{m.label}</span>
                                                <span className="font-mono">{m.actual}<small> / {m.target || 0}{m.unit}</small></span>
                                            </div>
                                            <div className="md-progress-bar">
                                                <div style={{ width: `${m.target ? Math.min(100, (m.actual / m.target) * 100) : 0}%`, background: m.color }} />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="md-info-tile">
                                    <Clock size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                                    <div style={{ minWidth: 0 }}>
                                        <span>{nextMeal ? 'Next meal' : 'Meals'}</span>
                                        <p>{nextMeal ? `${nextMeal.name}${nextMeal.time ? ` · ${nextMeal.time}` : ''}` : `All ${dietPlan.meals.length} logged today`}</p>
                                    </div>
                                </div>
                            </>
                        ) : (
                            <EmptyState
                                variant="dashed"
                                compact
                                description={memberData?.membershipType === 'pt' ? 'Your trainer hasn\'t assigned a diet plan yet.' : 'Diet plans come with PT membership.'}
                            />
                        )}
                    </Card>

                    {memberData && <ReferFriend />}
                </div>
            </div>

            <Modal isOpen={rateOpen} onClose={rateLater} title={`Rate ${myTrainer?.name || 'your trainer'}`}>
                <div className="ui-form">
                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', textAlign: 'center' }}>
                        How has training with {myTrainer?.name?.split(' ')[0] || 'your trainer'} been this month?
                    </p>
                    <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'center' }} role="radiogroup" aria-label="Rating">
                        {[1, 2, 3, 4, 5].map(n => (
                            <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
                                onClick={() => setStars(n)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
                                <Star size={32} color="var(--accent)" fill={n <= stars ? 'var(--accent)' : 'none'} />
                            </button>
                        ))}
                    </div>
                    <FormField label="Feedback" htmlFor="rate-feedback" required>
                        <textarea id="rate-feedback" className="input" rows={3} style={{ resize: 'none' }} maxLength={500}
                            placeholder="What do you like, or what could be better?" value={comment} onChange={e => setComment(e.target.value)} />
                    </FormField>
                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={rateLater}>Later</button>
                        <button className="btn btn-primary btn-sm" disabled={!stars || !comment.trim()} onClick={saveRating}>Submit rating</button>
                    </FormActions>
                </div>
            </Modal>
        </PageContainer>
    )
}
