import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { Flame, Trophy, CheckCircle2, Users, Zap } from 'lucide-react'
import { findCurrentMember } from '../../utils/helpers'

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
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>GYM</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>CHALLENGES</span>
                    </h1>
                    <p className="od-sub">Compete with fellow members, earn bonus points, and unlock badges</p>
                </div>
                <div className="page-header-actions">
                    <span className="tag tag-warning font-mono">{joinedCount} Active · {memberData?.points || 0} pts</span>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 'var(--space-5)' }}>
                {challenges.map(ch => {
                    const current = getProgress(ch)
                    const pct = Math.min(100, Math.round((current / ch.target) * 100))
                    const completed = current >= ch.target

                    return (
                        <div key={ch.id} className="card-flat" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 'var(--space-4)', borderTop: ch.joined ? '3px solid var(--accent)' : '3px solid transparent' }}>
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-3)' }}>
                                    <span className="tag tag-info">{ch.badge}</span>
                                    <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{ch.endsIn}</span>
                                </div>

                                <h3 style={{ fontWeight: 700, fontSize: 'var(--text-lg)', marginBottom: 'var(--space-2)' }}>{ch.title}</h3>
                                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{ch.description}</p>
                            </div>

                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-xs)', marginBottom: 6 }}>
                                    <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                                        {current.toLocaleString()} / {ch.target.toLocaleString()} {ch.unit}
                                    </span>
                                    <span className="font-mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>{pct}%</span>
                                </div>
                                <div style={{ height: 8, background: 'var(--border)', borderRadius: 'var(--radius-full)', overflow: 'hidden', marginBottom: 'var(--space-4)' }}>
                                    <div style={{ height: '100%', width: `${pct}%`, background: completed ? 'var(--success)' : 'var(--gradient-accent)', borderRadius: 'var(--radius-full)', transition: 'width 0.4s ease' }} />
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div style={{ display: 'flex', gap: 12, fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Trophy size={13} color="var(--accent)" /> +{ch.rewardPoints} pts</span>
                                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Users size={13} /> {ch.participants}</span>
                                    </div>

                                    {completed ? (
                                        <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                            <CheckCircle2 size={13} /> Completed
                                        </span>
                                    ) : (
                                        <button
                                            className={`btn btn-sm ${ch.joined ? 'btn-secondary' : 'btn-primary'}`}
                                            onClick={() => handleToggleJoin(ch.id)}
                                        >
                                            {ch.joined ? 'Joined ✓' : <><Zap size={13} /> Join (+25 pts)</>}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
