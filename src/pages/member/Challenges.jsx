import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { Trophy, CheckCircle2, Users, Zap } from 'lucide-react'
import { findCurrentMember, generateUuid, getChallengeProgress, challengeTiers, personalTarget, CHALLENGE_METRICS } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState } from '../../components/ui'
import ProgressRing from '../../components/ProgressRing'
import { localPoints } from '../../utils/goals'

const daysBetween = (from, to) => Math.round((new Date(to) - new Date(from)) / 86400000)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

function timeLabel(ch, today) {
    if (today < ch.startDate) return `Starts in ${plural(daysBetween(today, ch.startDate), 'day')}`
    if (today > ch.endDate) return 'Ended'
    const left = daysBetween(today, ch.endDate)
    return left === 0 ? 'Last day' : `${plural(left, 'day')} left`
}

export default function Challenges() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const today = new Date().toLocaleDateString('en-CA') // local YYYY-MM-DD

    const participations = state.challengeParticipants.filter(p => p.memberId === memberData?.id)
    const findParticipation = (challengeId) => participations.find(p => p.challengeId === challengeId)

    // Ended challenges stay visible only if the member took part
    const challenges = state.challenges
        .filter(ch => !ch.archivedAt && (ch.endDate >= today || findParticipation(ch.id)))
        .map(ch => ({
            ...ch,
            unit: CHALLENGE_METRICS[ch.metric]?.unit || '',
            participation: findParticipation(ch.id),
            participants: state.challengeParticipants.filter(p => p.challengeId === ch.id).length,
            endsIn: timeLabel(ch, today),
            ended: today > ch.endDate,
        }))

    const getProgress = (ch) => memberData
        ? getChallengeProgress(ch, memberData.id, state.clientAttendance, state.workoutLogs)
        : 0

    const handleJoin = (ch) => {
        if (!memberData) return
        dispatch({
            type: 'JOIN_CHALLENGE',
            payload: { id: generateUuid(), challengeId: ch.id, memberId: memberData.id, joinedAt: new Date().toISOString(), completedAt: null, target: personalTarget(ch, memberData.id, state.clientAttendance, state.workoutLogs) },
        })
    }

    const handleLeave = (ch) => {
        if (!memberData) return
        dispatch({ type: 'LEAVE_CHALLENGE', payload: { challengeId: ch.id, memberId: memberData.id } })
    }

    // Claims every tier reached so far. The database checks the progress again and awards the points.
    const handleClaim = (ch, tiers) => {
        if (!memberData) return
        const now = new Date().toISOString()
        dispatch({ type: 'COMPLETE_CHALLENGE', payload: { challengeId: ch.id, memberId: memberData.id, tiers: Object.fromEntries(tiers.map(t => [t.field, now])) } })
    }
    const points = memberData ? state.myPoints ?? localPoints(memberData.id, state) : { month: 0 }

    const joinedCount = challenges.filter(c => c.participation && challengeTiers(c, c.participation).some(t => !c.participation[t.field]) && !c.ended).length

    return (
        <PageContainer>
            <PageHeader
                title="Gym"
                accentTitle="Challenges"
                subtitle="Compete with fellow members, earn bonus points, and unlock badges"
                actions={
                    <span className="tag tag-warning font-mono">{joinedCount} Active · {points.month} pts this month</span>
                }
            />

            {challenges.length === 0 && (
                <EmptyState title="No challenges right now" description="Your gym hasn't started any challenges yet. Check back soon." />
            )}

            <div className="card-grid">
                {challenges.map(ch => {
                    const current = getProgress(ch)
                    const joined = Boolean(ch.participation)
                    const tiers = challengeTiers(ch, ch.participation)
                    const claimable = joined ? tiers.filter(t => current >= t.target && !ch.participation[t.field]) : []
                    const allDone = joined && tiers.every(t => ch.participation[t.field])
                    // Aim for the next tier not reached yet; the last one stays once everything is reached
                    const aim = tiers.find(t => current < t.target) || tiers[tiers.length - 1]
                    const pct = Math.min(100, Math.round((current / aim.target) * 100))
                    const completed = current >= aim.target

                    return (
                        <Card
                            key={ch.id}
                            accentPosition="top"
                            accentColor={joined ? 'var(--accent)' : 'transparent'}
                            style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}
                        >
                            {/* What: badge, time left, title, description */}
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-3)' }}>
                                    {ch.badge ? <span className="tag tag-info">{ch.badge}</span> : <span />}
                                    <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{ch.endsIn}</span>
                                </div>
                                <h3 style={{ fontWeight: 700, fontSize: 'var(--text-lg)', marginBottom: 'var(--space-2)' }}>{ch.title}</h3>
                                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{ch.description}</p>
                            </div>

                            {/* Progress: ring + count */}
                            <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 'var(--space-5)', padding: 'var(--space-4)', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)' }}>
                                <ProgressRing value={pct} size={88} strokeWidth={8} color={completed ? 'var(--success)' : 'var(--accent)'} />
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)', minWidth: 0 }}>
                                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Progress</span>
                                    <span className="font-mono" style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, lineHeight: 1.1 }}>
                                        {current.toLocaleString()} <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>/ {aim.target.toLocaleString()}</span>
                                    </span>
                                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{ch.unit}{tiers.length > 1 ? ` for ${aim.label}` : ''}</span>
                                    {ch.personalIncrease && (
                                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                            {joined ? 'Your personal target' : `Join to get your own target: ${ch.personalIncrease}% above your last 4 weeks`}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Reward + participants: same tile style as the owner Trainers card */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                                {[
                                    { icon: Trophy, label: 'Reward', value: tiers.length > 1 ? `Up to +${tiers.reduce((s, t) => s + t.points, 0)} pts` : `+${ch.rewardPoints} pts` },
                                    { icon: Users, label: 'Participants', value: ch.participants },
                                ].map((stat) => {
                                    const StatIcon = stat.icon
                                    return (
                                        <div key={stat.label} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', marginBottom: 'var(--space-1)', color: 'var(--accent)' }}>
                                                <StatIcon size={14} />
                                                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{stat.label}</span>
                                            </div>
                                            <span className="font-mono" style={{ fontWeight: 700 }}>{stat.value}</span>
                                        </div>
                                    )
                                })}
                            </div>

                            {tiers.length > 1 && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                                    {tiers.map(t => (
                                        <span key={t.field} className={`tag ${ch.participation?.[t.field] ? 'tag-success' : 'tag-neutral'}`}>
                                            {t.label}: {t.target.toLocaleString()} · +{t.points}{ch.participation?.[t.field] ? ' ✓' : ''}
                                        </span>
                                    ))}
                                </div>
                            )}

                            {/* Action pinned to the bottom so it lines up across cards */}
                            <div style={{ marginTop: 'auto' }}>
                                {allDone ? (
                                    <span className="tag tag-success" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4, padding: 'var(--space-2)' }}>
                                        <CheckCircle2 size={13} /> Completed
                                    </span>
                                ) : claimable.length > 0 ? (
                                    <button className="btn btn-sm btn-primary" style={{ width: '100%' }} onClick={() => handleClaim(ch, claimable)}>
                                        <Trophy size={13} /> Claim +{claimable.reduce((s, t) => s + t.points, 0)} pts
                                    </button>
                                ) : ch.participation?.completedAt ? (
                                    <span className="tag tag-success" style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-2)' }}>
                                        {ch.ended ? 'Completed' : `Next: ${aim.label} at ${aim.target.toLocaleString()}`}
                                    </span>
                                ) : joined ? (
                                    <button className="btn btn-sm btn-secondary" style={{ width: '100%' }} onClick={() => handleLeave(ch)} title="Leave challenge">
                                        Joined ✓
                                    </button>
                                ) : (
                                    <button
                                        className="btn btn-sm btn-primary"
                                        style={{ width: '100%' }}
                                        onClick={() => handleJoin(ch)}
                                        disabled={ch.ended || !memberData}
                                    >
                                        {ch.ended ? 'Ended' : <><Zap size={13} /> Join</>}
                                    </button>
                                )}
                            </div>
                        </Card>
                    )
                })}
            </div>
        </PageContainer>
    )
}
