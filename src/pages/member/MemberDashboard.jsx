import React, { useState } from 'react'
import { Star } from 'lucide-react'
import Modal from '../../components/Modal'
import { FormField, FormActions } from '../../components/ui'
import { useNavigate, Link } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import StatCard from '../../components/StatCard'
import { getInitials, formatDate, daysUntil, findCurrentMember, computeMemberStatus } from '../../utils/helpers'
import './MemberDashboard.css'

const CALENDAR_DAYS = Array.from({ length: 28 }, (_, i) => i + 1)

export default function MemberDashboard() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const navigate = useNavigate()

    // ── Get current member from state ──
    const memberData = findCurrentMember(state.members, user)
    const todayWorkout = state.workouts.find(w => w.memberId === memberData?.id)
    const totalExercises = todayWorkout?.exercises.length || 0
    const completedExercises = todayWorkout?.exercises.filter(e => e.completed).length || 0

    // ── Computed KPIs from actual member data ──
    const workoutsThisMonth = memberData?.totalWorkouts || 0
    const memberWeight = memberData?.weight || 0
    const memberStreak = memberData?.streak || 0
    const memberPoints = memberData?.points || 0
    const memberStatus = computeMemberStatus(memberData?.expiryDate, memberData?.status)
    const expiryDate = memberData?.expiryDate || ''
    const daysLeft = expiryDate ? daysUntil(expiryDate) : 0

    // ── Get assigned trainer info ──
    const myTrainer = memberData?.trainerId ? state.trainers.find(t => t.id === memberData.trainerId) : null
    const myRating = myTrainer ? (state.trainerRatings || []).find(r => r.trainerId === myTrainer.id && r.memberId === memberData.id) : null
    const [rateOpen, setRateOpen] = useState(false)
    const [stars, setStars] = useState(0)
    const [comment, setComment] = useState('')
    function openRate() { setStars(myRating?.rating || 0); setComment(myRating?.comment || ''); setRateOpen(true) }
    function saveRating() {
        dispatch({ type: 'RATE_TRAINER', payload: { trainerId: myTrainer.id, memberId: memberData.id, rating: stars, comment: comment.trim() } })
        setRateOpen(false)
    }

    // ── Dynamic attendance days from clientAttendance ──
    const gymDays = (state.clientAttendance || [])
        .filter(r => r.memberId === memberData?.id)
        .map(r => Number(r.date.split('-')[2]))
        .filter(d => !Number.isNaN(d))
    const todayLabel = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })

    // ── Build leaderboard from all members, sorted by points ──
    const lbSource = state.leaderboard?.length ? state.leaderboard : state.members
    const leaderboard = [...lbSource]
        .sort((a, b) => b.points - a.points)
        .slice(0, 5)
        .map((m, i) => {
            const colors = ['#8B5CF6', '#EC4899', 'var(--accent)', '#EF4444', '#22C55E', '#F59E0B']
            const isYou = m.id === memberData?.id || m.profileId === user?.id
            return {
                name: isYou ? `${m.name.split(' ')[0]} (You)` : `${m.name.split(' ')[0]} ${m.name.split(' ').pop()[0]}.`,
                initials: getInitials(m.name),
                color: colors[i % colors.length],
                points: m.points,
                rank: i + 1,
                isYou
            }
        })

    const myRank = leaderboard.find(l => l.isYou)
    const aboveRank = leaderboard.find(l => l.rank === (myRank?.rank || 0) - 1)

    return (
        <div className="md animate-fade-in-up">
            {/* Header */}
            <div className="page-header">
                <div>
                    <h1 className="md-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>GOOD MORNING,</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>{memberData?.name?.split(' ')[0]?.toUpperCase()}</span>
                    </h1>
                    <p className="md-sub font-mono">{todayLabel} · {memberData?.goal || 'Training'} · 🔥 {memberStreak}-day streak</p>
                </div>
                <div className="page-header-actions" style={{ textAlign: 'right', flexDirection: 'column', alignItems: 'flex-end', gap: 0 }}>
                    <p style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Membership Valid Until</p>
                    <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                        {expiryDate ? formatDate(expiryDate) : '—'}{' '}
                        <span style={{ color: memberStatus === 'active' ? 'var(--success)' : memberStatus === 'expiring' ? 'var(--warning)' : 'var(--danger)' }}>
                            {memberStatus === 'active' ? '✓ Active' : memberStatus === 'expiring' ? `⚠ ${daysLeft}d left` : '✕ Expired'}
                        </span>
                    </p>
                </div>
            </div>

            <div className="md-layout">
                <div className="md-main">
                    {/* KPI Cards — computed from member data */}
                    <div className="grid-stats grid-stats--3" style={{ marginBottom: 'var(--space-6)' }}>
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
                    </div>

                    {/* Today's Workout */}
                    <div className="card-flat" style={{ marginBottom: 'var(--space-6)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
                            <h3 style={{ fontWeight: 800, letterSpacing: '0.05em' }}>Today's Workout</h3>
                            <Link to="/member/workout-log" style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>Full Plan →</Link>
                        </div>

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

                                {/* Progress Bar */}
                                <div className="md-progress-bar" style={{ marginBottom: 'var(--space-4)' }}>
                                    <div style={{ width: `${totalExercises > 0 ? (completedExercises / totalExercises * 100) : 0}%` }} />
                                </div>

                                {/* Exercise List */}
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
                            <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)', padding: 'var(--space-4)' }}>No workout assigned for today. Check your workout plan!</p>
                        )}
                    </div>

                    {/* Today's Nutrition */}
                    <div className="card-flat">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
                            <h3 style={{ fontWeight: 800, letterSpacing: '0.05em' }}>Today's Nutrition</h3>
                            <Link to="/member/diet" style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>Diet Plan →</Link>
                        </div>
                        <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/member/calories')}>CALORIES</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/member/diet')}>MEAL SCHEDULE</button>
                        </div>
                    </div>
                </div>

                {/* Right Sidebar */}
                <div className="md-right">
                    {/* Attendance Calendar */}
                    <div className="card-flat">
                        <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>Attendance</h3>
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
                    </div>

                    {/* Leaderboard — from state members */}
                    <div className="card-flat">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
                            <h3 style={{ fontWeight: 700 }}>Leaderboard</h3>
                            <span className="tag tag-success" style={{ fontSize: 9 }}>FCR CHALLENGE</span>
                        </div>
                        {leaderboard.map((l, i) => (
                            <div key={i} className={`md-lb-row ${l.isYou ? 'md-lb-you' : ''}`}>
                                <span style={{ fontWeight: 800, fontSize: 'var(--text-sm)', width: 16 }}>{l.rank}</span>
                                <div style={{ width: 28, height: 28, borderRadius: 'var(--radius-full)', background: l.color, color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800 }}>{l.initials}</div>
                                <span style={{ flex: 1, fontSize: 'var(--text-sm)', fontWeight: l.isYou ? 700 : 400 }}>{l.name}</span>
                                <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--accent)', fontWeight: 700 }}>{l.points.toLocaleString()} pts</span>
                            </div>
                        ))}
                        {myRank && aboveRank && (
                            <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 'var(--space-3)', textAlign: 'center' }}>{aboveRank.points - myRank.points} pts to #{myRank.rank - 1}</p>
                        )}
                    </div>

                    {/* Trainer Info */}
                    {myTrainer && (
                        <div className="card-flat">
                            <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-3)' }}>Your Trainer</h3>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                <div style={{ width: 36, height: 36, borderRadius: 'var(--radius-full)', background: 'var(--accent)', color: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>{getInitials(myTrainer.name)}</div>
                                <div>
                                    <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{myTrainer.name}</p>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                        {myTrainer.specialization} · ★ {myTrainer.rating ?? '—'}{myTrainer.ratingCount ? ` (${myTrainer.ratingCount} rating${myTrainer.ratingCount === 1 ? '' : 's'})` : ''}
                                    </p>
                                </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-2)', marginTop: 'var(--space-3)' }}>
                                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                    {myRating ? `Your rating: ${'★'.repeat(myRating.rating)}${'☆'.repeat(5 - myRating.rating)}` : 'Not rated yet'}
                                </span>
                                <button className="btn btn-secondary btn-sm" onClick={openRate}>{myRating ? 'Edit rating' : 'Rate trainer'}</button>
                            </div>
                        </div>
                    )}

                    <Modal isOpen={rateOpen} onClose={() => setRateOpen(false)} title={`Rate ${myTrainer?.name || 'your trainer'}`}>
                        <div className="ui-form">
                            <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'center' }} role="radiogroup" aria-label="Rating">
                                {[1, 2, 3, 4, 5].map(n => (
                                    <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
                                        onClick={() => setStars(n)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
                                        <Star size={32} color="var(--accent)" fill={n <= stars ? 'var(--accent)' : 'none'} />
                                    </button>
                                ))}
                            </div>
                            <FormField label="Comment (optional)">
                                <textarea className="input" rows={3} style={{ resize: 'none' }} maxLength={500}
                                    placeholder="What do you like, or what could be better?" value={comment} onChange={e => setComment(e.target.value)} />
                            </FormField>
                            <FormActions>
                                <button className="btn btn-secondary btn-sm" onClick={() => setRateOpen(false)}>Cancel</button>
                                <button className="btn btn-primary btn-sm" disabled={!stars} style={{ opacity: stars ? 1 : 0.4 }} onClick={saveRating}>Save rating</button>
                            </FormActions>
                        </div>
                    </Modal>
                </div>
            </div>
        </div>
    )
}
