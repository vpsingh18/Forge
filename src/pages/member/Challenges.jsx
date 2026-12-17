import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { Trophy, CheckCircle2, Users, Zap } from 'lucide-react'
import { findCurrentMember, generateUuid, getChallengeProgress, CHALLENGE_METRICS } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState } from '../../components/ui'
import ProgressRing from '../../components/ProgressRing'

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
        .filter(ch => ch.endDate >= today || findParticipation(ch.id))
        .map(ch => ({
            ...ch,
            unit: CHALLENGE_METRICS[ch.metric]?.unit || '',
            participation: findParticipation(ch.id),
            participants: state.challengeParticipants.filter(p => p.challengeId === ch.id).length,
            endsIn: timeLabel(ch, today),
            ended: today > ch.endDate,
        }))

    const getProgress = (ch) => memberData
        ? Math.min(getChallengeProgress(ch, memberData.id, state.clientAttendance, state.workoutLogs), ch.target)
        : 0

    const handleJoin = (ch) => {
        if (!memberData) return
        dispatch({
            type: 'JOIN_CHALLENGE',
            payload: { id: generateUuid(), challengeId: ch.id, memberId: memberData.id, joinedAt: new Date().toISOString(), completedAt: null },
        })
    }

    const handleLeave = (ch) => {
        if (!memberData) return
        dispatch({ type: 'LEAVE_CHALLENGE', payload: { challengeId: ch.id, memberId: memberData.id } })
    }

    // Reward is paid once: completedAt is set together with the points
    const handleClaim = (ch) => {
        if (!memberData || ch.participation?.completedAt) return
        dispatch({ type: 'COMPLETE_CHALLENGE', payload: { challengeId: ch.id, memberId: memberData.id, completedAt: new Date().toISOString() } })
        dispatch({ type: 'UPDATE_MEMBER', payload: { id: memberData.id, points: (memberData.points || 0) + ch.rewardPoints } })
    }

    const joinedCount = challenges.filter(c => c.participation && !c.participation.completedAt && !c.ended).length

    return (
        <PageContainer>
            <PageHeader
                title="Gym"
                accentTitle="Challenges"
                subtitle="Compete with fellow members, earn bonus points, and unlock badges"
                actions={
                    <span className="tag tag-warning font-mono">{joinedCount} Active · {memberData?.points || 0} pts</span>
                }
            />

            {challenges.length === 0 && (
                <EmptyState title="No challenges right now" description="Your gym hasn't started any challenges yet. Check back soon." />
            )}

            <div className="card-grid">
                {challenges.map(ch => {
                    const current = getProgress(ch)
                    const pct = Math.min(100, Math.round((current / ch.target) * 100))
                    const completed = current >= ch.target
                    const joined = Boolean(ch.participation)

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
                                        {current.toLocaleString()} <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>/ {ch.target.toLocaleString()}</span>
                                    </span>
                                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{ch.unit}</span>
                                </div>
                            </div>

                            {/* Reward + participants: same tile style as the owner Trainers card */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                                {[
                                    { icon: Trophy, label: 'Reward', value: `+${ch.rewardPoints} pts` },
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

                            {/* Action pinned to the bottom so it lines up across cards */}
                            <div style={{ marginTop: 'auto' }}>
                                {ch.participation?.completedAt ? (
                                    <span className="tag tag-success" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4, padding: 'var(--space-2)' }}>
                                        <CheckCircle2 size={13} /> Completed
                                    </span>
                                ) : joined && completed ? (
                                    <button className="btn btn-sm btn-primary" style={{ width: '100%' }} onClick={() => handleClaim(ch)}>
                                        <Trophy size={13} /> Claim +{ch.rewardPoints} pts
                                    </button>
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
