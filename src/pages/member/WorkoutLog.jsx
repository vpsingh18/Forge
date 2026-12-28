import { useSearchParams } from 'react-router-dom'
import { Check } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { calculateCalories, calculateTotalCalories, calorieWeight, findCurrentMember, generateUuid, withTickedDurations } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState } from '../../components/ui'
import ProgramHistory from '../../components/ProgramHistory'
import './WorkoutLog.css'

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
                // Dated record for challenges (kcal from the MET formula) plus the workout count; the database awards points from it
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
                        // Done in order: only the next exercise can be ticked, and only the last ticked one undone
                        const firstOpen = workout.exercises.findIndex(e => !e.completed)
                        const currentIndex = firstOpen === -1 ? total : firstOpen
                        const lastDoneIndex = workout.exercises.findLastIndex(e => e.completed)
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
                                <ol className="workout-steps">
                                    {withTickedDurations(workout.exercises).map((ex, i) => {
                                        const cals = calculateCalories(ex.name, weight.kg, ex.duration || 10)
                                        const status = [
                                            ex.completed && 'is-done',
                                            i < currentIndex && 'is-linked',
                                            i === currentIndex && 'is-current',
                                            i === currentIndex && i > 0 && 'is-reached',
                                        ].filter(Boolean).join(' ')
                                        return (
                                            <li key={ex.id} className={`workout-step ${status}`}>
                                                <button
                                                    type="button"
                                                    className="workout-step-btn"
                                                    aria-pressed={Boolean(ex.completed)}
                                                    disabled={i !== currentIndex && i !== lastDoneIndex}
                                                    onClick={() => toggle(workout.id, ex.id)}
                                                >
                                                    <span className="workout-step-circle" aria-hidden="true">
                                                        {ex.completed ? <Check size={16} strokeWidth={3} /> : i + 1}
                                                    </span>
                                                    <span className="workout-step-text">
                                                        <span className="workout-step-name">{ex.name}</span>
                                                        <span className="workout-step-meta">{ex.sets} sets × {ex.reps} reps · {ex.rest} rest · {ex.weight}</span>
                                                    </span>
                                                    <span className="workout-step-kcal font-mono">~{cals} kcal</span>
                                                </button>
                                            </li>
                                        )
                                    })}
                                </ol>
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
