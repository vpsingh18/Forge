import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { calculateCalories, calculateTotalCalories, calorieWeight, findCurrentMember, withTickedDurations } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState } from '../../components/ui'

export default function CaloriesBurnt() {
    const { state } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    // Ticked exercises use real minutes between ticks, so totals move as the member logs (Realtime keeps state current)
    const workouts = state.workouts
        .filter(w => w.memberId === memberData?.id)
        .map(w => ({ ...w, exercises: withTickedDurations(w.exercises || []) }))
    const weight = calorieWeight(memberData)

    // Only ticked exercises have burnt anything; ticks clear every Monday, so this is the week so far
    const burnt = workout => calculateTotalCalories(workout.exercises.filter(ex => ex.completed), weight.kg)
    const totalCalories = workouts.reduce((sum, w) => sum + burnt(w), 0)

    return (
        <PageContainer>
            <PageHeader
                title="Calories"
                accentTitle="Burnt"
                subtitle={`Estimated using MET formula · ${weight.isDefault ? `Based on ${weight.kg}kg default weight (add your weight in Profile)` : `Based on your ${weight.kg}kg body weight`}`}
            />

            <Card style={{ textAlign: 'center', padding: 'var(--space-10)' }}>
                <div style={{ fontSize: '3rem', marginBottom: 'var(--space-3)' }}>🔥</div>
                <div className="font-mono text-gradient" style={{ fontSize: '3.5rem', fontWeight: 800, lineHeight: 1.1 }}>
                    {totalCalories}
                </div>
                <div style={{ fontSize: 'var(--text-lg)', color: 'var(--text-secondary)', marginTop: 'var(--space-2)' }}>
                    kcal from exercises finished this week
                </div>
            </Card>

            {workouts.length === 0 ? (
                <EmptyState title="No workouts logged yet" description="Assigned workouts will appear here. Tick off exercises in your Workout Log to see the calories you burn." />
            ) : (
                workouts.map(workout => {
                    const planTotal = burnt(workout)
                    return (
                        <Card
                            key={workout.id}
                            title={workout.name}
                            subtitle={workout.day}
                            headerActions={
                                <div style={{ textAlign: 'right' }}>
                                    <div className="font-mono" style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, color: 'var(--accent)' }}>{planTotal}</div>
                                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>kcal burnt</div>
                                </div>
                            }
                        >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                                {workout.exercises.map(ex => {
                                    const cals = ex.completed ? calculateCalories(ex.name, weight.kg, ex.duration || 10) : 0
                                    const pct = planTotal > 0 ? Math.round((cals / planTotal) * 100) : 0
                                    return (
                                        <div key={ex.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
                                            <div style={{ width: 120, fontSize: 'var(--text-sm)', fontWeight: 600, flexShrink: 0 }}>{ex.name}</div>
                                            <div style={{ flex: 1, height: 8, background: 'var(--border)', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                                                <div style={{ height: '100%', width: `${pct}%`, background: 'var(--gradient-accent)', borderRadius: 'var(--radius-full)' }} />
                                            </div>
                                            <div className="font-mono" style={{ fontSize: ex.completed ? 'var(--text-sm)' : 'var(--text-xs)', color: ex.completed ? 'var(--accent)' : 'var(--text-muted)', fontWeight: 700, width: 88, whiteSpace: 'nowrap', textAlign: 'right', flexShrink: 0 }}>
                                                {ex.completed ? `${cals} kcal` : 'Not done yet'}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </Card>
                    )
                })
            )}
        </PageContainer>
    )
}
