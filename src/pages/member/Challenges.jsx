import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { Trophy, CheckCircle2, Users, Zap } from 'lucide-react'
import { findCurrentMember } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card } from '../../components/ui'
import ProgressRing from '../../components/ProgressRing'

const INITIAL_CHALLENGES = [
    {
        id: 'ch-1',
        title: 'Iron Week Streak',
        description: 'Log at least 5 workouts in a single 7-day stretch.',
        rewardPoints: 250,
        badge: '⚡ Iron Week',
        target: 5,
        unit: 'workouts',
        participants: 0,
        endsIn: '4 days left',
        joined: false,
    },
    {
        id: 'ch-2',
        title: '10,000 kcal Burn',
        description: 'Burn a combined 10,000 kcal across your logged workouts this month.',
        rewardPoints: 500,
        badge: '🔥 Calorie Crusher',
        target: 10000,
        unit: 'kcal',
        participants: 0,
        endsIn: '12 days left',
        joined: false,
    },
    {
        id: 'ch-3',
        title: '30-Day Consistency',
        description: 'Check in at the gym 20 times this month to unlock Forge Master.',
        rewardPoints: 800,
        badge: '💪 Forge Master',
        target: 20,
        unit: 'check-ins',
        participants: 0,
        endsIn: '18 days left',
        joined: false,
    },
]

export default function Challenges() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const storageKey = `forge_challenges_joined_${memberData?.id || user?.id || 'guest'}`

    const [challenges, setChallenges] = useState(() => {
        let joinedMap = {}
        try {
            const raw = localStorage.getItem(storageKey)
            joinedMap = raw ? JSON.parse(raw) : {}
        } catch {
            joinedMap = {}
        }
        return INITIAL_CHALLENGES.map(ch => ({
            ...ch,
            joined: Boolean(joinedMap[ch.id]),
            participants: joinedMap[ch.id] ? ch.participants + 1 : ch.participants,
        }))
    })

    const getProgress = (ch) => {
        if (ch.id === 'ch-1') return Math.min(memberData?.streak || 0, ch.target)
        if (ch.id === 'ch-2') return Math.min((memberData?.totalWorkouts || 0) * 320, ch.target)
        return Math.min(memberData?.totalWorkouts || 0, ch.target)
    }

    const handleToggleJoin = (id) => {
        setChallenges(prev => {
            const nextList = prev.map(ch => {
                if (ch.id !== id) return ch
                const nextJoined = !ch.joined
                if (nextJoined && memberData) {
                    dispatch({
                        type: 'UPDATE_MEMBER',
                        payload: { id: memberData.id, points: (memberData.points || 0) + 25 }
                    })
                }
                return {
                    ...ch,
                    joined: nextJoined,
                    participants: Math.max(0, ch.participants + (nextJoined ? 1 : -1))
                }
            })
            try {
                const map = Object.fromEntries(nextList.filter(c => c.joined).map(c => [c.id, true]))
                localStorage.setItem(storageKey, JSON.stringify(map))
            } catch {
                // ignore storage errors
            }
            return nextList
        })
    }

    const joinedCount = challenges.filter(c => c.joined).length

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

            <div className="card-grid">
                {challenges.map(ch => {
                    const current = getProgress(ch)
                    const pct = Math.min(100, Math.round((current / ch.target) * 100))
                    const completed = current >= ch.target

                    return (
                        <Card
                            key={ch.id}
                            accentPosition="top"
                            accentColor={ch.joined ? 'var(--accent)' : 'transparent'}
                            style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}
                        >
                            {/* What: badge, time left, title, description */}
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-3)' }}>
                                    <span className="tag tag-info">{ch.badge}</span>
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
                                {completed ? (
                                    <span className="tag tag-success" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4, padding: 'var(--space-2)' }}>
                                        <CheckCircle2 size={13} /> Completed
                                    </span>
                                ) : (
                                    <button
                                        className={`btn btn-sm ${ch.joined ? 'btn-secondary' : 'btn-primary'}`}
                                        style={{ width: '100%' }}
                                        onClick={() => handleToggleJoin(ch.id)}
                                    >
                                        {ch.joined ? 'Joined ✓' : <><Zap size={13} /> Join (+25 pts)</>}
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
