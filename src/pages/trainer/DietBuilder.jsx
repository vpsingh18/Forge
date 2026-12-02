import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { findCurrentTrainer } from '../../utils/helpers'
import { Plus, Trash2, Save, UtensilsCrossed, CheckCircle2, Flame } from 'lucide-react'

const FOOD_PRESETS = [
    { name: 'Oats with Milk', qty: '100g', calories: 380, protein: 14, carbs: 62, fat: 8 },
    { name: 'Egg Whites (4)', qty: '4 large', calories: 68, protein: 14, carbs: 1, fat: 0 },
    { name: 'Whole Eggs (2)', qty: '2 large', calories: 140, protein: 12, carbs: 1, fat: 10 },
    { name: 'Whey Protein Shake', qty: '1 scoop', calories: 120, protein: 24, carbs: 3, fat: 2 },
    { name: 'Chicken Breast', qty: '200g', calories: 330, protein: 62, carbs: 0, fat: 7 },
    { name: 'Paneer (Low Fat)', qty: '150g', calories: 280, protein: 28, carbs: 4, fat: 16 },
    { name: 'Brown Rice', qty: '150g', calories: 170, protein: 4, carbs: 36, fat: 1 },
    { name: 'Sweet Potato', qty: '150g', calories: 130, protein: 2, carbs: 30, fat: 0 },
    { name: 'Grilled Fish', qty: '200g', calories: 260, protein: 46, carbs: 0, fat: 8 },
    { name: 'Almonds', qty: '30g', calories: 170, protein: 6, carbs: 6, fat: 15 },
    { name: 'Banana', qty: '1 medium', calories: 105, protein: 1, carbs: 27, fat: 0 },
    { name: 'Mixed Vegetables', qty: '150g', calories: 65, protein: 3, carbs: 13, fat: 0 },
]

const EMPTY_MEALS = [
    { id: 'meal-1', name: 'Breakfast', time: '8:00 AM', items: [] },
    { id: 'meal-2', name: 'Lunch', time: '1:00 PM', items: [] },
    { id: 'meal-3', name: 'Post-Workout', time: '6:30 PM', items: [] },
    { id: 'meal-4', name: 'Dinner', time: '8:30 PM', items: [] },
]

export default function DietBuilder() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const trainerData = findCurrentTrainer(state.trainers, user)

    const ptClients = useMemo(() => {
        const myPts = state.members.filter(m => m.membershipType === 'pt' && m.trainerId === trainerData?.id)
        if (myPts.length > 0) return myPts
        const pts = state.members.filter(m => m.membershipType === 'pt')
        return pts.length > 0 ? pts : state.members
    }, [state.members, trainerData?.id])

    const [selectedId, setSelectedId] = useState('')
    const selectedMemberId = ptClients.some(c => c.id === selectedId) ? selectedId : (ptClients[0]?.id || '')
    const [drafts, setDrafts] = useState({})
    const [customFood, setCustomFood] = useState({ mealId: 'meal-1', name: '', qty: '', calories: '', protein: '', carbs: '', fat: '' })
    const [savedToast, setSavedToast] = useState(false)

    const basePlan = useMemo(() => {
        const existing = state.diets.find(d => d.memberId === selectedMemberId)
        if (existing) {
            return {
                targets: {
                    calories: existing.targetCalories || 2400,
                    protein: existing.targetProtein || 160,
                    carbs: existing.targetCarbs || 260,
                    fat: existing.targetFat || 70,
                },
                meals: existing.meals.map(m => ({ ...m, items: [...m.items] })),
            }
        }
        return {
            targets: { calories: 2400, protein: 160, carbs: 260, fat: 70 },
            meals: EMPTY_MEALS.map(m => ({ ...m, items: [] })),
        }
    }, [selectedMemberId, state.diets])

    const currentDraft = drafts[selectedMemberId] || basePlan
    const targets = currentDraft.targets
    const meals = currentDraft.meals

    const setSelectedMemberId = (id) => setSelectedId(id)
    const setTargets = (updater) => {
        setDrafts(prev => {
            const cur = prev[selectedMemberId] || basePlan
            const nextTargets = typeof updater === 'function' ? updater(cur.targets) : updater
            return { ...prev, [selectedMemberId]: { ...cur, targets: nextTargets } }
        })
    }
    const setMeals = (updater) => {
        setDrafts(prev => {
            const cur = prev[selectedMemberId] || basePlan
            const nextMeals = typeof updater === 'function' ? updater(cur.meals) : updater
            return { ...prev, [selectedMemberId]: { ...cur, meals: nextMeals } }
        })
    }

    const totals = useMemo(() => {
        return meals.reduce((acc, meal) => {
            meal.items.forEach(item => {
                acc.calories += Number(item.calories) || 0
                acc.protein += Number(item.protein) || 0
                acc.carbs += Number(item.carbs) || 0
                acc.fat += Number(item.fat) || 0
            })
            return acc
        }, { calories: 0, protein: 0, carbs: 0, fat: 0 })
    }, [meals])

    const addPresetToMeal = (mealId, preset) => {
        setMeals(prev => prev.map(m => m.id === mealId ? { ...m, items: [...m.items, { ...preset }] } : m))
    }

    const removeItemFromMeal = (mealId, idx) => {
        setMeals(prev => prev.map(m => m.id === mealId ? { ...m, items: m.items.filter((_, i) => i !== idx) } : m))
    }

    const addMealSlot = () => {
        const newId = `meal-${Date.now()}`
        setMeals(prev => [...prev, { id: newId, name: `Meal ${prev.length + 1}`, time: '4:00 PM', items: [] }])
    }

    const removeMealSlot = (mealId) => {
        setMeals(prev => prev.filter(m => m.id !== mealId))
    }

    const handleAddCustom = (e) => {
        e.preventDefault()
        if (!customFood.name.trim()) return
        const item = {
            name: customFood.name.trim(),
            qty: customFood.qty.trim() || '1 serving',
            calories: Number(customFood.calories) || 0,
            protein: Number(customFood.protein) || 0,
            carbs: Number(customFood.carbs) || 0,
            fat: Number(customFood.fat) || 0,
        }
        addPresetToMeal(customFood.mealId || meals[0]?.id, item)
        setCustomFood(prev => ({ ...prev, name: '', qty: '', calories: '', protein: '', carbs: '', fat: '' }))
    }

    const handleSavePlan = () => {
        if (!selectedMemberId) return
        dispatch({
            type: 'SAVE_DIET_PLAN',
            payload: {
                id: `diet-${selectedMemberId}`,
                memberId: selectedMemberId,
                trainerId: trainerData?.id || null,
                targetCalories: Number(targets.calories) || 2400,
                targetProtein: Number(targets.protein) || 160,
                targetCarbs: Number(targets.carbs) || 260,
                targetFat: Number(targets.fat) || 70,
                meals,
                createdAt: new Date().toISOString().split('T')[0],
            }
        })
        setDrafts(prev => {
            const next = { ...prev }
            delete next[selectedMemberId]
            return next
        })
        setSavedToast(true)
        setTimeout(() => setSavedToast(false), 2500)
    }

    const selectedClient = ptClients.find(c => c.id === selectedMemberId)

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>DIET</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>BUILDER</span>
                    </h1>
                    <p className="od-sub">Create and assign personalised meal plans for PT clients</p>
                </div>
                <div className="page-header-actions" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    {savedToast && (
                        <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={14} /> Assigned to {selectedClient?.name}
                        </span>
                    )}
                    <button className="btn btn-primary btn-sm" onClick={handleSavePlan}>
                        <Save size={15} /> Assign Diet Chart
                    </button>
                </div>
            </div>

            {/* Client & Macro Targets */}
            <div className="card-flat" style={{ display: 'grid', gridTemplateColumns: '1.4fr repeat(4, 1fr)', gap: 'var(--space-4)', alignItems: 'end' }}>
                <div className="rev-fg">
                    <label className="rev-fg-label">PT Client</label>
                    <select className="input" value={selectedMemberId} onChange={e => setSelectedMemberId(e.target.value)}>
                        {ptClients.map(c => (
                            <option key={c.id} value={c.id}>{c.name} ({c.goal})</option>
                        ))}
                    </select>
                </div>
                {[
                    { key: 'calories', label: 'Target kcal' },
                    { key: 'protein', label: 'Protein (g)' },
                    { key: 'carbs', label: 'Carbs (g)' },
                    { key: 'fat', label: 'Fat (g)' },
                ].map(({ key, label }) => (
                    <div key={key} className="rev-fg">
                        <label className="rev-fg-label">{label}</label>
                        <input
                            className="input font-mono"
                            type="number"
                            value={targets[key]}
                            onChange={e => setTargets(prev => ({ ...prev, [key]: e.target.value }))}
                        />
                    </div>
                ))}
            </div>

            {/* Live Macro Summary */}
            <div className="card-flat" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 'var(--space-4)', textAlign: 'center' }}>
                {[
                    { label: 'Planned Calories', actual: totals.calories, target: targets.calories, unit: 'kcal', color: 'var(--accent)' },
                    { label: 'Protein', actual: totals.protein, target: targets.protein, unit: 'g', color: 'var(--success)' },
                    { label: 'Carbs', actual: totals.carbs, target: targets.carbs, unit: 'g', color: 'var(--info)' },
                    { label: 'Fat', actual: totals.fat, target: targets.fat, unit: 'g', color: 'var(--danger)' },
                ].map(m => (
                    <div key={m.label}>
                        <div className="font-mono" style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, color: m.color }}>
                            {m.actual}<span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>/{m.target}{m.unit}</span>
                        </div>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: 2 }}>{m.label}</div>
                    </div>
                ))}
            </div>

            {/* Quick Add Custom Food */}
            <form className="card-flat" onSubmit={handleAddCustom} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.4fr 0.9fr 0.7fr 0.7fr 0.7fr 0.7fr auto', gap: 10, alignItems: 'end' }}>
                <div className="rev-fg">
                    <label className="rev-fg-label">Add to Meal</label>
                    <select className="input" value={customFood.mealId} onChange={e => setCustomFood(p => ({ ...p, mealId: e.target.value }))}>
                        {meals.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                </div>
                <div className="rev-fg">
                    <label className="rev-fg-label">Food Item</label>
                    <input className="input" placeholder="e.g. Greek Yogurt" value={customFood.name} onChange={e => setCustomFood(p => ({ ...p, name: e.target.value }))} />
                </div>
                <div className="rev-fg">
                    <label className="rev-fg-label">Qty</label>
                    <input className="input" placeholder="150g" value={customFood.qty} onChange={e => setCustomFood(p => ({ ...p, qty: e.target.value }))} />
                </div>
                <div className="rev-fg">
                    <label className="rev-fg-label">kcal</label>
                    <input className="input font-mono" type="number" placeholder="120" value={customFood.calories} onChange={e => setCustomFood(p => ({ ...p, calories: e.target.value }))} />
                </div>
                <div className="rev-fg">
                    <label className="rev-fg-label">P (g)</label>
                    <input className="input font-mono" type="number" placeholder="15" value={customFood.protein} onChange={e => setCustomFood(p => ({ ...p, protein: e.target.value }))} />
                </div>
                <div className="rev-fg">
                    <label className="rev-fg-label">C (g)</label>
                    <input className="input font-mono" type="number" placeholder="8" value={customFood.carbs} onChange={e => setCustomFood(p => ({ ...p, carbs: e.target.value }))} />
                </div>
                <div className="rev-fg">
                    <label className="rev-fg-label">F (g)</label>
                    <input className="input font-mono" type="number" placeholder="2" value={customFood.fat} onChange={e => setCustomFood(p => ({ ...p, fat: e.target.value }))} />
                </div>
                <button type="submit" className="btn btn-primary btn-sm" style={{ height: 40 }}>
                    <Plus size={15} /> Add
                </button>
            </form>

            {/* Meal Slots */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                {meals.map(meal => {
                    const mealCals = meal.items.reduce((s, it) => s + (Number(it.calories) || 0), 0)
                    return (
                        <div key={meal.id} className="card-flat">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)', flexWrap: 'wrap', gap: 10 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                    <UtensilsCrossed size={16} color="var(--accent)" />
                                    <input
                                        className="input"
                                        style={{ width: 170, fontWeight: 700, padding: '6px 10px' }}
                                        value={meal.name}
                                        onChange={e => setMeals(prev => prev.map(m => m.id === meal.id ? { ...m, name: e.target.value } : m))}
                                    />
                                    <input
                                        className="input font-mono"
                                        style={{ width: 110, fontSize: 'var(--text-xs)', padding: '6px 10px' }}
                                        value={meal.time}
                                        onChange={e => setMeals(prev => prev.map(m => m.id === meal.id ? { ...m, time: e.target.value } : m))}
                                    />
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                    <span className="font-mono" style={{ color: 'var(--accent)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                                        <Flame size={14} /> {mealCals} kcal
                                    </span>
                                    <select
                                        className="input"
                                        style={{ width: 190, padding: '6px 10px', fontSize: 'var(--text-xs)' }}
                                        value=""
                                        onChange={e => {
                                            const preset = FOOD_PRESETS.find(f => f.name === e.target.value)
                                            if (preset) addPresetToMeal(meal.id, preset)
                                        }}
                                    >
                                        <option value="">+ Quick add preset...</option>
                                        {FOOD_PRESETS.map(f => (
                                            <option key={f.name} value={f.name}>{f.name} ({f.calories} kcal)</option>
                                        ))}
                                    </select>
                                    {meals.length > 1 && (
                                        <button className="btn btn-ghost btn-sm" onClick={() => removeMealSlot(meal.id)} title="Remove meal">
                                            <Trash2 size={14} color="var(--danger)" />
                                        </button>
                                    )}
                                </div>
                            </div>

                            {meal.items.length === 0 ? (
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', padding: 'var(--space-3) 0' }}>
                                    No items yet — pick a preset food above or add a custom item.
                                </p>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                    {meal.items.map((item, idx) => (
                                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)' }}>
                                            <div>
                                                <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{item.name}</span>
                                                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginLeft: 8 }}>{item.qty}</span>
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                                                <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                                    {item.calories} kcal · P:{item.protein}g C:{item.carbs}g F:{item.fat}g
                                                </span>
                                                <button className="btn btn-ghost btn-sm" onClick={() => removeItemFromMeal(meal.id, idx)}>
                                                    <Trash2 size={13} color="var(--danger)" />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )
                })}
            </div>

            <div>
                <button className="btn btn-secondary btn-sm" onClick={addMealSlot}>
                    <Plus size={14} /> Add Meal Slot
                </button>
            </div>
        </div>
    )
}
