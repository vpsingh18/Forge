import { useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { calculateCalories, calculateTotalCalories, calorieWeight, findCurrentMember, generateUuid, withTickedDurations } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState } from '../../components/ui'
import ProgramHistory from '../../components/ProgramHistory'

export default function WorkoutLog() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const [searchParams, setSearchParams] = useSearchParams()
    const search = searchParams.get('q') || ''
    const setSearch = (val) => setSearchParams(val ? { q: val } : {}, { replace: true })

    const memberData = findCurrentMember(state.members, user)
    const workouts = state.workouts.filter(w => w.memberId === memberData?.id)
    const history = (state.workoutHistory || []).filter(w => w.memberId === memberData?.id)
    const weight = calorieWeight(memberData)
    const q = search.trim().toLowerCase()
    const filteredWorkouts = q
        ? workouts.filter(w =>
            w.name?.toLowerCase().includes(q) ||
            w.day?.toLowerCase().includes(q) ||
            (w.exercises || []).some(ex => ex.name?.toLowerCase().includes(q))
        )
        : workouts

    const toggle = (workoutId, exerciseId) => {
        const workout = workouts.find(w => w.id === workoutId)
        const target = workout?.exercises.find(e => e.id === exerciseId)
        const wasDone = workout ? workout.exercises.every(e => e.completed) : false
        const completedAt = new Date().toISOString()
        dispatch({ type: 'TOGGLE_WORKOUT_EXERCISE', payload: { workoutId, exerciseId, completedAt } })

        if (workout && target && !target.completed && !wasDone && memberData) {
            const nowDone = workout.exercises.every(e => e.id === exerciseId ? true : e.completed)
            // Un-ticking and re-ticking must not count the same workout twice on one day
            const today = new Date().toLocaleDateString('en-CA')
            // The database also enforces this (one log per member, workout and local day) across devices
            const alreadyLoggedToday = state.workoutLogs.some(l =>
                l.memberId === memberData.id && l.workoutId === workoutId && l.logDate === today
            )
            if (nowDone && !alreadyLoggedToday) {
                // Dated record for challenges (kcal from the MET formula) plus the completion's counters/points
                dispatch({
                    type: 'ADD_WORKOUT_LOG',
                    payload: {
                        id: generateUuid(),
                        memberId: memberData.id,
                        workoutId,
                        // Real minutes between ticks where believable, estimates otherwise
                        kcal: calculateTotalCalories(withTickedDurations(workout.exercises.map(e =>
                            e.id === exerciseId ? { ...e, completed: true, completedAt } : e
                        )), weight.kg),
                        logDate: today,
                        completedAt: new Date().toISOString(),
                    },
                    memberPatch: {
                        id: memberData.id,
                        totalWorkouts: (memberData.totalWorkouts || 0) + 1,
                        streak: (memberData.streak || 0) + 1,
                        points: (memberData.points || 0) + 50,
                    },
                })
            }
        }
    }

    return (
        <PageContainer>
            <PageHeader
                title="Workout"
                accentTitle="Log"
                subtitle={`Track your exercises and mark them complete${weight.isDefault ? ` · kcal based on ${weight.kg}kg default weight (add your weight in Profile)` : ""}`}
                actions={workouts.length > 0 ? (
                    <input
                        className="input input-sm"
                        style={{ width: 200 }}
                        placeholder="Search workout, day, exercise..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                    />
                ) : null}
            />

            {workouts.length === 0 ? (
                <EmptyState title="No workout plans assigned yet. Ask your trainer!" />
            ) : (
                <>
                    {filteredWorkouts.length === 0 ? (
                        <EmptyState title={<>No workouts match &ldquo;{search}&rdquo;.</>} />
                    ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
                    {filteredWorkouts.map(workout => {
                        const done = workout.exercises.filter(e => e.completed).length
                        const total = workout.exercises.length
                        return (
                            <Card
                                key={workout.id}
                                title={workout.name}
                                subtitle={`${workout.day} · ${total} exercises`}
                                headerActions={
                                    <span className={`tag ${done === total ? 'tag-success' : done > 0 ? 'tag-warning' : 'tag-info'}`}>
                                        {done}/{total} done
                                    </span>
                                }
                            >
                                <div style={{ height: 4, background: 'var(--border)', borderRadius: 'var(--radius-full)', marginBottom: 'var(--space-5)', overflow: 'hidden' }}>
                                    <div style={{ height: '100%', width: `${total > 0 ? (done / total) * 100 : 0}%`, background: 'var(--gradient-accent)', borderRadius: 'var(--radius-full)', transition: 'width 0.5s ease' }} />
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                                    {withTickedDurations(workout.exercises).map(ex => {
                                        const cals = calculateCalories(ex.name, weight.kg, ex.duration || 10)
                                        return (
                                            <div
                                                key={ex.id}
                                                onClick={() => toggle(workout.id, ex.id)}
                                                style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)', padding: 'var(--space-4)', background: ex.completed ? 'var(--success-bg)' : 'var(--bg-input)', border: `1px solid ${ex.completed ? 'var(--success)' : 'var(--border)'}`, borderRadius: 'var(--radius-lg)', cursor: 'pointer', transition: 'all var(--transition-base)' }}
                                            >
                                                <div style={{ width: 24, height: 24, borderRadius: 'var(--radius-sm)', border: `2px solid ${ex.completed ? 'var(--success)' : 'var(--border-light)'}`, background: ex.completed ? 'var(--success)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all var(--transition-fast)' }}>
                                                    {ex.completed && <span style={{ color: 'white', fontSize: 12, fontWeight: 700 }}>✓</span>}
                                                </div>
                                                <div style={{ flex: 1 }}>
                                                    <p style={{ fontWeight: 600, textDecoration: ex.completed ? 'line-through' : 'none', opacity: ex.completed ? 0.6 : 1 }}>{ex.name}</p>
                                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{ex.sets} sets × {ex.reps} reps · {ex.rest} rest · {ex.weight}</p>
                                                </div>
                                                <span className="font-mono" style={{ fontSize: 'var(--text-sm)', color: 'var(--accent)', fontWeight: 600 }}>~{cals} kcal</span>
                                            </div>
                                        )
                                    })}
                                </div>
                            </Card>
                        )
                    })}
                </div>
                    )}
                </>
            )}

            {history.length > 0 && (
                <Card title="Past Programs" subtitle="Programs your trainer assigned before your current one">
                    <ProgramHistory history={history} programs={state.programs} trainers={state.trainers} />
                </Card>
            )}
        </PageContainer>
    )
}
