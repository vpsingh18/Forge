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

    const totalCalories = workouts.reduce((sum, w) => sum + calculateTotalCalories(w.exercises, weight.kg), 0)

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
                    Total kcal across all plans
                </div>
            </Card>

            {workouts.length === 0 ? (
                <EmptyState title="No workouts logged yet" description="Assigned workouts will appear here with estimated calorie expenditure." />
            ) : (
                workouts.map(workout => {
                    const planTotal = calculateTotalCalories(workout.exercises, weight.kg)
                    return (
                        <Card
                            key={workout.id}
                            title={workout.name}
                            subtitle={workout.day}
                            headerActions={
                                <div style={{ textAlign: 'right' }}>
                                    <div className="font-mono" style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, color: 'var(--accent)' }}>{planTotal}</div>
                                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>kcal total</div>
                                </div>
                            }
                        >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                                {workout.exercises.map(ex => {
                                    const cals = calculateCalories(ex.name, weight.kg, ex.duration || 10)
                                    const pct = planTotal > 0 ? Math.round((cals / planTotal) * 100) : 0
                                    return (
                                        <div key={ex.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
                                            <div style={{ width: 120, fontSize: 'var(--text-sm)', fontWeight: 600, flexShrink: 0 }}>{ex.name}</div>
                                            <div style={{ flex: 1, height: 8, background: 'var(--border)', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                                                <div style={{ height: '100%', width: `${pct}%`, background: 'var(--gradient-accent)', borderRadius: 'var(--radius-full)' }} />
                                            </div>
                                            <div className="font-mono" style={{ fontSize: 'var(--text-sm)', color: 'var(--accent)', fontWeight: 700, width: 70, textAlign: 'right', flexShrink: 0 }}>
                                                {cals} kcal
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
