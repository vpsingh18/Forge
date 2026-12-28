import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { calculateCalories, calculateTotalCalories, calorieWeight, findCurrentMember, generateUuid, withTickedDurations } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState } from '../../components/ui'
import ProgramHistory from '../../components/ProgramHistory'
import './WorkoutLog.css'

// Two poses swapped while moving, so the figure climbs down hand over hand; the rope runs at x=12
function RopeClimber({ onDone }) {
    return (
        <span className="workout-climb" aria-hidden="true">
            {/* the poses animate too, so only the climb itself may end it */}
            <svg className="workout-climber" viewBox="0 0 24 32" onAnimationEnd={e => e.target === e.currentTarget && onDone()}>
                <circle cx="17" cy="8" r="3.2" />
                <path d="M17 11.5V19" />
                <path className="workout-climber-a" d="M17 13L12 6M17 13L12 15M17 19L12 21L14 27M17 19L19 24L13 29" />
                <path className="workout-climber-b" d="M17 13L12 10M17 13L13 18L12 17M17 19L12 24L14 30M17 19L20 22L13 25" />
            </svg>
        </span>
    )
}

export default function WorkoutLog() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const [searchParams, setSearchParams] = useSearchParams()
    const search = searchParams.get('q') || ''
    const setSearch = (val) => setSearchParams(val ? { q: val } : {}, { replace: true })

    const [climbingFrom, setClimbingFrom] = useState(null) // id of the exercise just ticked, while the figure climbs to the next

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
        const hasNext = workout?.exercises.at(-1)?.id !== exerciseId
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        setClimbingFrom(target && !target.completed && hasNext && !reducedMotion ? exerciseId : null)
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
                                        const climbing = ex.id === climbingFrom
                                        const arriving = i > 0 && workout.exercises[i - 1].id === climbingFrom
                                        const status = [
                                            ex.completed && 'is-done',
                                            i < currentIndex && 'is-linked',
                                            i === currentIndex && 'is-current',
                                            i === currentIndex && i > 0 && !arriving && 'is-reached',
                                            climbing && 'is-climbing',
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
                                                {climbing && <RopeClimber onDone={() => setClimbingFrom(null)} />}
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
