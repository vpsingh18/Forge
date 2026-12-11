import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { findCurrentMember } from '../../utils/helpers'
import { CheckCircle2 } from 'lucide-react'

export default function DietPlan() {
    const { state } = useApp()
    const { user } = useAuth()
    const memberData = findCurrentMember(state.members, user)
    const todayKey = new Date().toISOString().split('T')[0]
    const storageKey = `forge_diet_checked_${memberData?.id || user?.id || 'guest'}_${todayKey}`

    const [checkedMeals, setCheckedMeals] = useState(() => {
        try {
            const raw = localStorage.getItem(storageKey)
            return raw ? JSON.parse(raw) : {}
        } catch {
            return {}
        }
    })

    // Only PT members see diet plan
    if (memberData?.membershipType !== 'pt' && user?.membershipType !== 'pt') {
        return (
            <div className="animate-fade-in-up">
                <div className="page-header">
                    <h1>Diet Plan</h1>
                </div>
                <div className="card-flat" style={{ textAlign: 'center', padding: 'var(--space-16)' }}>
                    <div style={{ fontSize: '3rem', marginBottom: 'var(--space-4)' }}>🔒</div>
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-2)' }}>PT Membership Required</h3>
                    <p style={{ color: 'var(--text-secondary)' }}>Diet plans are available exclusively for Personal Training members. Speak to the gym owner to upgrade.</p>
                </div>
            </div>
        )
    }

    const plan = state.diets.find(d => d.memberId === memberData?.id)

    if (!plan) {
        return (
            <div className="animate-fade-in-up">
                <div className="page-header">
                    <h1>My Diet Plan</h1>
                </div>
                <div className="card-flat" style={{ textAlign: 'center', padding: 'var(--space-16)', color: 'var(--text-muted)' }}>
                    No diet plan assigned yet. Your trainer can build one for you from the Diet Builder.
                </div>
            </div>
        )
    }

    const totals = plan.meals.reduce((acc, meal) => {
        meal.items.forEach(item => {
            acc.calories += Number(item.calories) || 0
            acc.protein += Number(item.protein) || 0
            acc.carbs += Number(item.carbs) || 0
            acc.fat += Number(item.fat) || 0
        })
        return acc
    }, { calories: 0, protein: 0, carbs: 0, fat: 0 })

    const toggleMeal = (mealId) => {
        setCheckedMeals(prev => {
            const next = { ...prev, [mealId]: !prev[mealId] }
            try {
                localStorage.setItem(storageKey, JSON.stringify(next))
            } catch {
                // ignore storage errors
            }
            return next
        })
    }

    const completedMealsCount = plan.meals.filter(m => checkedMeals[m.id]).length

    return (
        <div className="animate-fade-in-up">
            <div className="page-header">
                <div>
                    <h1>My Diet Plan</h1>
                    <p>Personalized nutrition from your trainer · {completedMealsCount}/{plan.meals.length} meals logged today</p>
                </div>
            </div>

            {/* Macro Summary */}
            <div className="card-flat grid-stats" style={{ marginBottom: 'var(--space-6)', textAlign: 'center' }}>
                {[
                    { label: 'Calories', value: plan.targetCalories, actual: totals.calories, unit: 'kcal', color: 'var(--accent)' },
                    { label: 'Protein', value: plan.targetProtein, actual: totals.protein, unit: 'g', color: 'var(--success)' },
                    { label: 'Carbs', value: plan.targetCarbs, actual: totals.carbs, unit: 'g', color: 'var(--info)' },
                    { label: 'Fat', value: plan.targetFat, actual: totals.fat, unit: 'g', color: 'var(--danger)' }
                ].map(({ label, value, actual, unit, color }) => (
                    <div key={label}>
                        <div className="font-mono" style={{ fontSize: 'var(--text-2xl)', fontWeight: 700, color }}>{actual}<span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{unit}</span></div>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{label}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>Target: {value}{unit}</div>
                    </div>
                ))}
            </div>

            {/* Meals */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                {plan.meals.map(meal => {
                    const mealCals = meal.items.reduce((s, i) => s + (Number(i.calories) || 0), 0)
                    const isDone = !!checkedMeals[meal.id]
                    return (
                        <div className="card-flat" key={meal.id} style={{ borderLeft: isDone ? '4px solid var(--success)' : '4px solid transparent' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                    <button
                                        className={`btn btn-sm ${isDone ? 'btn-primary' : 'btn-secondary'}`}
                                        onClick={() => toggleMeal(meal.id)}
                                        style={{ padding: '6px 10px' }}
                                    >
                                        <CheckCircle2 size={15} /> {isDone ? 'Logged' : 'Mark Done'}
                                    </button>
                                    <div>
                                        <h3 style={{ fontWeight: 700, textDecoration: isDone ? 'line-through' : 'none', opacity: isDone ? 0.7 : 1 }}>{meal.name}</h3>
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{meal.time}</p>
                                    </div>
                                </div>
                                <div className="font-mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>{mealCals} kcal</div>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                                {meal.items.map((item, i) => (
                                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--space-3)', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)' }}>
                                        <div>
                                            <p style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{item.name}</p>
                                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>{item.qty}</p>
                                        </div>
                                        <div style={{ display: 'flex', gap: 'var(--space-4)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', textAlign: 'right' }}>
                                            <span className="font-mono">{item.calories}kcal</span>
                                            <span>P:{item.protein}g C:{item.carbs}g F:{item.fat}g</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
