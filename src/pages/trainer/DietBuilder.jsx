import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { findCurrentTrainer, todayISO } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState, FormField, FormActions, Select } from '../../components/ui'
import { Plus, Trash2, Save, UtensilsCrossed, CheckCircle2, Flame, Target, Sparkles } from 'lucide-react'
import './DietBuilder.css'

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

    // Only this trainer's own clients: saving replaces the member's plan, and no copy of the old one is kept
    const trainerId = trainerData?.id
    const ptClients = useMemo(
        () => trainerId ? state.members.filter(m => m.membershipType === 'pt' && m.trainerId === trainerId) : [],
        [state.members, trainerId]
    )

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
        const saved = dispatch({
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
                createdAt: todayISO(),
            }
        })
        // keep the edits on screen until the save is confirmed, so a failed save can be retried;
        // edits made while the save was in flight stay
        const memberId = selectedMemberId
        const submittedDraft = drafts[memberId]
        saved.then(ok => {
            if (!ok) return
            setDrafts(prev => {
                if (prev[memberId] !== submittedDraft) return prev
                const next = { ...prev }
                delete next[memberId]
                return next
            })
            setSavedToast(true)
            setTimeout(() => setSavedToast(false), 2500)
        })
    }

    const selectedClient = ptClients.find(c => c.id === selectedMemberId)
    const totalFoodItems = meals.reduce((sum, m) => sum + m.items.length, 0)

    const header = (
        <PageHeader
            title="Diet"
            accentTitle="Builder"
            subtitle="Create and assign personalised meal plans for PT members"
        />
    )

    if (ptClients.length === 0) {
        return (
            <PageContainer>
                {header}
                <EmptyState
                    icon={<UtensilsCrossed size={40} strokeWidth={1.5} />}
                    title="No PT clients yet"
                    description="You can build diet plans here once a personal training member is assigned to you."
                />
            </PageContainer>
        )
    }

    return (
        <PageContainer>
            {header}

            {/* ══ Setup, Targets & Quick-Add Controls Panel ══ */}
            <section className="db-controls-panel" aria-label="Diet Builder Controls">
                <div className="db-controls-label">
                    <span>Plan Configuration &amp; Macro Telemetry</span>
                    {selectedClient && (
                        <span className="tag tag-info">{selectedClient.name} · {selectedClient.goal}</span>
                    )}
                </div>

                {/* 1. Client & Macro Targets */}
                <Card
                    accentPosition="top"
                    accentColor="var(--accent)"
                    title={
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                            <Target size={16} color="var(--accent)" /> Member &amp; Daily Targets
                        </span>
                    }
                    subtitle="Select member and adjust calorie/macro goals"
                >
                    <div className="db-targets-grid">
                        <FormField label="PT Member">
                            <Select value={selectedMemberId} onChange={e => setSelectedMemberId(e.target.value)}>
                                {ptClients.map(c => (
                                    <option key={c.id} value={c.id}>{c.name} ({c.goal})</option>
                                ))}
                            </Select>
                        </FormField>
                        {[
                            { key: 'calories', label: 'Target kcal' },
                            { key: 'protein', label: 'Protein (g)' },
                            { key: 'carbs', label: 'Carbs (g)' },
                            { key: 'fat', label: 'Fat (g)' },
                        ].map(({ key, label }) => (
                            <FormField key={key} label={label}>
                                <input
                                    className="input font-mono"
                                    type="number"
                                    value={targets[key]}
                                    onChange={e => setTargets(prev => ({ ...prev, [key]: e.target.value }))}
                                />
                            </FormField>
                        ))}
                    </div>
                </Card>

                {/* 2. Live Macro Telemetry Tiles */}
                <div className="db-macro-grid">
                    {[
                        { label: 'Planned Calories', actual: totals.calories, target: Number(targets.calories) || 0, unit: 'kcal', color: 'var(--accent)' },
                        { label: 'Protein', actual: totals.protein, target: Number(targets.protein) || 0, unit: 'g', color: 'var(--success)' },
                        { label: 'Carbs', actual: totals.carbs, target: Number(targets.carbs) || 0, unit: 'g', color: 'var(--info)' },
                        { label: 'Fat', actual: totals.fat, target: Number(targets.fat) || 0, unit: 'g', color: 'var(--danger)' },
                    ].map(m => {
                        const pct = m.target > 0 ? Math.min(100, Math.round((m.actual / m.target) * 100)) : 0
                        return (
                            <div key={m.label} className="db-macro-tile">
                                <div className="db-macro-tile-head">
                                    <span>{m.label}</span>
                                    <span style={{ color: m.color }}>{pct}%</span>
                                </div>
                                <div className="font-mono" style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, color: m.color, lineHeight: 1.1 }}>
                                    {m.actual}
                                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', fontWeight: 600 }}>
                                        /{m.target}{m.unit}
                                    </span>
                                </div>
                                <div className="db-macro-bar">
                                    <div className="db-macro-bar-fill" style={{ width: `${pct}%`, background: m.color }} />
                                </div>
                            </div>
                        )
                    })}
                </div>

                {/* 3. Quick Add Custom Food */}
                <Card
                    as="form"
                    onSubmit={handleAddCustom}
                    className="db-quick-add-card"
                    title={
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>
                            <Sparkles size={15} color="var(--accent)" /> Quick Add Custom Food
                        </span>
                    }
                    headerActions={<span className="tag" style={{ background: 'var(--bg-input)', color: 'var(--text-muted)' }}>Custom Entry</span>}
                >
                    <div className="db-quick-add-grid">
                        <FormField label="Add to Meal">
                            <Select value={customFood.mealId} onChange={e => setCustomFood(p => ({ ...p, mealId: e.target.value }))}>
                                {meals.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                            </Select>
                        </FormField>
                        <FormField label="Food Item">
                            <input className="input" placeholder="e.g. Greek Yogurt" value={customFood.name} onChange={e => setCustomFood(p => ({ ...p, name: e.target.value }))} />
                        </FormField>
                        <FormField label="Qty">
                            <input className="input" placeholder="150g" value={customFood.qty} onChange={e => setCustomFood(p => ({ ...p, qty: e.target.value }))} />
                        </FormField>
                        <FormField label="kcal">
                            <input className="input font-mono" type="number" placeholder="120" value={customFood.calories} onChange={e => setCustomFood(p => ({ ...p, calories: e.target.value }))} />
                        </FormField>
                        <FormField label="P (g)">
                            <input className="input font-mono" type="number" placeholder="15" value={customFood.protein} onChange={e => setCustomFood(p => ({ ...p, protein: e.target.value }))} />
                        </FormField>
                        <FormField label="C (g)">
                            <input className="input font-mono" type="number" placeholder="8" value={customFood.carbs} onChange={e => setCustomFood(p => ({ ...p, carbs: e.target.value }))} />
                        </FormField>
                        <FormField label="F (g)">
                            <input className="input font-mono" type="number" placeholder="2" value={customFood.fat} onChange={e => setCustomFood(p => ({ ...p, fat: e.target.value }))} />
                        </FormField>
                        <button type="submit" className="btn btn-primary">
                            <Plus size={15} /> Add
                        </button>
                    </div>
                </Card>
            </section>

            {/* ══ Built Diet Plan Meals Section ══ */}
            <div className="db-meals-divider">
                <div className="db-meals-heading">
                    <h2>Meal Plan Schedule</h2>
                    <span className="tag tag-info">{meals.length} slots · {totalFoodItems} items</span>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addMealSlot}>
                    <Plus size={14} /> Add Meal Slot
                </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                {meals.map(meal => {
                    const mealCals = meal.items.reduce((s, it) => s + (Number(it.calories) || 0), 0)
                    return (
                        <Card key={meal.id} accentPosition="left" accentColor="var(--accent)">
                            <div className="db-meal-header">
                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                                    <div className="db-meal-icon">
                                        <UtensilsCrossed size={16} />
                                    </div>
                                    <input
                                        className="input input-sm"
                                        style={{ width: 170, fontWeight: 700 }}
                                        value={meal.name}
                                        onChange={e => setMeals(prev => prev.map(m => m.id === meal.id ? { ...m, name: e.target.value } : m))}
                                    />
                                    <input
                                        className="input input-sm font-mono"
                                        style={{ width: 110 }}
                                        value={meal.time}
                                        onChange={e => setMeals(prev => prev.map(m => m.id === meal.id ? { ...m, time: e.target.value } : m))}
                                    />
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                                    <span className="db-meal-cals-pill font-mono">
                                        <Flame size={13} /> {mealCals} kcal · {meal.items.length} {meal.items.length === 1 ? 'item' : 'items'}
                                    </span>
                                    <Select
                                        size="sm"
                                        style={{ width: 220 }}
                                        placeholder="+ Quick add preset..."
                                        value=""
                                        onChange={e => {
                                            const preset = FOOD_PRESETS.find(f => f.name === e.target.value)
                                            if (preset) addPresetToMeal(meal.id, preset)
                                        }}
                                    >
                                        {FOOD_PRESETS.map(f => (
                                            <option key={f.name} value={f.name}>{f.name} ({f.calories} kcal)</option>
                                        ))}
                                    </Select>
                                    {meals.length > 1 && (
                                        <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => removeMealSlot(meal.id)} title="Remove meal">
                                            <Trash2 size={14} />
                                        </button>
                                    )}
                                </div>
                            </div>

                            {meal.items.length === 0 ? (
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', padding: 'var(--space-2) 0' }}>
                                    No items yet — pick a preset food above or add a custom item.
                                </p>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                                    {meal.items.map((item, idx) => (
                                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                                            <div>
                                                <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{item.name}</span>
                                                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginLeft: 8 }}>{item.qty}</span>
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
                                                <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                                    {item.calories} kcal · P:{item.protein}g C:{item.carbs}g F:{item.fat}g
                                                </span>
                                                <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => removeItemFromMeal(meal.id, idx)}>
                                                    <Trash2 size={13} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>
                    )
                })}
            </div>

            {/* Assign sits after the plan: build first, then assign */}
            <FormActions className="db-assign-bar">
                {savedToast && (
                    <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <CheckCircle2 size={14} /> Assigned to {selectedClient?.name}
                    </span>
                )}
                <button className="btn btn-primary" onClick={handleSavePlan}>
                    <Save size={15} /> Assign Diet Chart{selectedClient ? ` to ${selectedClient.name}` : ''}
                </button>
            </FormActions>
        </PageContainer>
    )
}
