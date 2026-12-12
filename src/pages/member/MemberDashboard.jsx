import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, Avatar } from '../../components/ui'
import StatCard from '../../components/StatCard'
import { formatDate, daysUntil, findCurrentMember, computeMemberStatus } from '../../utils/helpers'
import './MemberDashboard.css'

const CALENDAR_DAYS = Array.from({ length: 28 }, (_, i) => i + 1)

export default function MemberDashboard() {
    const { state, refreshData } = useApp()
    const { user, joinGymByCode, isSupabaseConfigured } = useAuth()
    const navigate = useNavigate()
    const [joinCodeInput, setJoinCodeInput] = useState('')
    const [joinError, setJoinError] = useState('')
    const [joiningGym, setJoiningGym] = useState(false)

    const memberData = findCurrentMember(state.members, user)
    const todayWorkout = state.workouts.find(w => w.memberId === memberData?.id)
    const totalExercises = todayWorkout?.exercises.length || 0
    const completedExercises = todayWorkout?.exercises.filter(e => e.completed).length || 0

    const workoutsThisMonth = memberData?.totalWorkouts || 0
    const memberWeight = memberData?.weight || 0
    const memberStreak = memberData?.streak || 0
    const memberPoints = memberData?.points || 0
    const memberStatus = computeMemberStatus(memberData?.expiryDate, memberData?.status)
    const expiryDate = memberData?.expiryDate || ''
    const daysLeft = expiryDate ? daysUntil(expiryDate) : 0

    const myTrainer = memberData?.trainerId ? state.trainers.find(t => t.id === memberData.trainerId) : null

    const gymDays = (state.clientAttendance || [])
        .filter(r => r.memberId === memberData?.id)
        .map(r => Number(r.date.split('-')[2]))
        .filter(d => !Number.isNaN(d))
    const todayLabel = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })

    const lbSource = state.leaderboard?.length ? state.leaderboard : state.members
    const leaderboard = [...lbSource]
        .sort((a, b) => b.points - a.points)
        .slice(0, 5)
        .map((m, i) => {
            const colors = ['#8B5CF6', '#EC4899', 'var(--accent)', '#EF4444', '#22C55E', '#F59E0B']
            const isYou = m.id === memberData?.id || m.profileId === user?.id
            return {
                name: isYou ? `${m.name.split(' ')[0]} (You)` : `${m.name.split(' ')[0]} ${m.name.split(' ').pop()[0]}.`,
                fullName: m.name,
                color: colors[i % colors.length],
                points: m.points,
                rank: i + 1,
                isYou
            }
        })

    const myRank = leaderboard.find(l => l.isYou)
    const aboveRank = leaderboard.find(l => l.rank === (myRank?.rank || 0) - 1)

    const handleJoinGym = async (e) => {
        e.preventDefault()
        setJoinError('')
        setJoiningGym(true)
        const { error } = await joinGymByCode(joinCodeInput)
        setJoiningGym(false)
        if (error) {
            setJoinError(error)
        } else {
            setJoinCodeInput('')
            refreshData?.({ silent: false })
        }
    }

    return (
        <PageContainer>
            {isSupabaseConfigured && !user?.gymId && (
                <Card
                    as="form"
                    onSubmit={handleJoinGym}
                    accentPosition="left"
                    title="Connect to Your Gym"
                    subtitle="Enter the Gym Invite Code from your gym owner to access your workouts, diet plan, and leaderboard."
                    headerActions={
                        <>
                            <input
                                className="input input-sm font-mono"
                                style={{ width: 170 }}
                                placeholder="FORGE-XXXXXX"
                                value={joinCodeInput}
                                onChange={e => setJoinCodeInput(e.target.value.toUpperCase())}
                            />
                            <button type="submit" className="btn btn-primary btn-sm" disabled={joiningGym || !joinCodeInput.trim()}>
                                {joiningGym ? 'Joining...' : 'Join Gym'}
                            </button>
                        </>
                    }
                >
                    {joinError && <p style={{ fontSize: 'var(--text-xs)', color: 'var(--danger)' }}>{joinError}</p>}
                </Card>
            )}
            <PageHeader
                title="Good Morning,"
                accentTitle={memberData?.name?.split(' ')[0]?.toUpperCase() || 'MEMBER'}
                subtitle={`${todayLabel} · ${memberData?.goal || 'Training'} · 🔥 ${memberStreak}-day streak`}
                actions={
                    <div style={{ textAlign: 'right' }}>
                        <p style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Membership Valid Until</p>
                        <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                            {expiryDate ? formatDate(expiryDate) : '—'}{' '}
                            <span style={{ color: memberStatus === 'active' ? 'var(--success)' : memberStatus === 'expiring' ? 'var(--warning)' : 'var(--danger)' }}>
                                {memberStatus === 'active' ? '✓ Active' : memberStatus === 'expiring' ? `⚠ ${daysLeft}d left` : '✕ Expired'}
                            </span>
                        </p>
                    </div>
                }
            />

            <div className="md-layout">
                <div className="md-main">
                    <StatGrid cols={3}>
                        <StatCard
                            label="Total Workouts"
                            value={workoutsThisMonth}
                            trend={`🔥 ${memberStreak} streak`}
                            trendDirection="none"
                            trendVariant="success"
                            sub={`Goal: ${memberData?.goal || 'General'}`}
                        />
                        <StatCard
                            label="Points Earned"
                            value={memberPoints.toLocaleString()}
                            trend={myRank ? `#${myRank.rank} rank` : '—'}
                            trendDirection="none"
                            trendVariant="warning"
                            sub={`${memberData?.badges?.length || 0} badges unlocked`}
                        />
                        <StatCard
                            label="Current Weight"
                            value={`${memberWeight}KG`}
                            trend={memberData?.membershipType === 'pt' ? 'PT Member' : 'Regular'}
                            trendDirection="none"
                            trendVariant={memberData?.membershipType === 'pt' ? 'info' : 'warning'}
                            sub={myTrainer ? `Trainer: ${myTrainer.name}` : 'No trainer assigned'}
                        />
                    </StatGrid>

                    <Card
                        title="Today's Workout"
                        headerActions={<Link to="/member/workout-log" style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>Full Plan →</Link>}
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
                            </>
                        ) : (
                            <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>No workout assigned for today. Check your workout plan!</p>
                        )}
                    </Card>

                    <Card
                        title="Today's Nutrition"
                        headerActions={<Link to="/member/diet" style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>Diet Plan →</Link>}
                    >
                        <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/member/calories')}>CALORIES</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/member/diet')}>MEAL SCHEDULE</button>
                        </div>
                    </Card>
                </div>

                {/* Right Sidebar */}
                <div className="md-right">
                    <Card title="Attendance">
                        <div className="md-cal-grid">
                            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} className="md-cal-label">{d}</span>)}
                            {CALENDAR_DAYS.map(d => (
                                <div key={d} className={`md-cal-day ${gymDays.includes(d) ? 'md-cal-attended' : ''}`}>{d}</div>
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: 'var(--space-4)', marginTop: 'var(--space-3)', fontSize: 'var(--text-xs)' }}>
                            <span>■ {gymDays.length} present</span>
                            <span style={{ color: 'var(--text-muted)' }}>{workoutsThisMonth} total workouts</span>
                        </div>
                    </Card>

                    <Card
                        title="Leaderboard"
                        headerActions={<span className="tag tag-success" style={{ fontSize: 9 }}>FCR CHALLENGE</span>}
                    >
                        {leaderboard.map((l, i) => (
                            <div key={i} className={`md-lb-row ${l.isYou ? 'md-lb-you' : ''}`}>
                                <span style={{ fontWeight: 800, fontSize: 'var(--text-sm)', width: 16 }}>{l.rank}</span>
                                <Avatar
                                    name={l.fullName}
                                    size="sm"
                                    style={{ width: 28, height: 28, fontSize: 10, background: l.color, color: '#fff' }}
                                />
                                <span style={{ flex: 1, fontSize: 'var(--text-sm)', fontWeight: l.isYou ? 700 : 400 }}>{l.name}</span>
                                <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--accent)', fontWeight: 700 }}>{l.points.toLocaleString()} pts</span>
                            </div>
                        ))}
                        {myRank && aboveRank && (
                            <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 'var(--space-3)', textAlign: 'center' }}>{aboveRank.points - myRank.points} pts to #{myRank.rank - 1}</p>
                        )}
                    </Card>

                    {myTrainer && (
                        <Card title="Your Trainer">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                <Avatar name={myTrainer.name} size="sm" />
                                <div>
                                    <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{myTrainer.name}</p>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{myTrainer.specialization} · ★ {myTrainer.rating}</p>
                                </div>
                            </div>
                        </Card>
                    )}
                </div>
            </div>
        </PageContainer>
    )
}
