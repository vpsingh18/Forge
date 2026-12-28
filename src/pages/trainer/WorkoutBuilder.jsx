import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { generateUuid, todayISO } from '../../utils/helpers'
import { Plus, Check, Trash2, Save, Dumbbell, Search, X, Minus, Calendar, Eye } from 'lucide-react'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, EmptyState, FormField, FormGrid, FormActions, Select } from '../../components/ui'
import Modal from '../../components/Modal'
import { useUndoableDelete } from '../../hooks/useUndoableDelete'
import { useSaveStatus } from '../../hooks/useSaveStatus'
import './WorkoutBuilder.css'

const EXERCISE_LIBRARY = [
    { name: 'Barbell Bench Press', category: 'Strength Training', muscle: 'Chest', type: 'Compound', equipment: 'Barbell' },
    { name: 'Incline Barbell Press', category: 'Strength Training', muscle: 'Chest', type: 'Compound', equipment: 'Barbell' },
    { name: 'Decline Barbell Press', category: 'Strength Training', muscle: 'Chest', type: 'Compound', equipment: 'Barbell' },
    { name: 'Dumbbell Flat Press', category: 'Strength Training', muscle: 'Chest', type: 'Compound', equipment: 'Dumbbell' },
    { name: 'Incline Dumbbell Press', category: 'Strength Training', muscle: 'Chest', type: 'Compound', equipment: 'Dumbbell' },
    { name: 'Dumbbell Chest Flyes', category: 'Strength Training', muscle: 'Chest', type: 'Isolation', equipment: 'Dumbbell' },
    { name: 'Dumbbell Pullover', category: 'Strength Training', muscle: 'Chest', type: 'Isolation', equipment: 'Dumbbell' },
    { name: 'Chest Press Machine', category: 'Machine', muscle: 'Chest', type: 'Compound', equipment: 'Machine' },
    { name: 'Pec Deck Fly', category: 'Machine', muscle: 'Chest', type: 'Isolation', equipment: 'Machine' },
    { name: 'Cable Flyes (High-to-Low)', category: 'Machine', muscle: 'Chest', type: 'Isolation', equipment: 'Cable' },
    { name: 'Cable Flyes (Low-to-High)', category: 'Machine', muscle: 'Chest', type: 'Isolation', equipment: 'Cable' },
    { name: 'Push-ups', category: 'Bodyweight', muscle: 'Chest', type: 'Compound', equipment: 'None' },
    { name: 'Diamond Push-ups', category: 'Bodyweight', muscle: 'Chest', type: 'Compound', equipment: 'None' },
    { name: 'Chest Dips', category: 'Bodyweight', muscle: 'Chest', type: 'Compound', equipment: 'Parallel Bars' },
    { name: 'Conventional Deadlift', category: 'Strength Training', muscle: 'Back', type: 'Compound', equipment: 'Barbell' },
    { name: 'Sumo Deadlift', category: 'Strength Training', muscle: 'Back', type: 'Compound', equipment: 'Barbell' },
    { name: 'Bent Over Barbell Row', category: 'Strength Training', muscle: 'Back', type: 'Compound', equipment: 'Barbell' },
    { name: 'One-Arm Dumbbell Row', category: 'Strength Training', muscle: 'Back', type: 'Compound', equipment: 'Dumbbell' },
    { name: 'T-Bar Row', category: 'Strength Training', muscle: 'Back', type: 'Compound', equipment: 'Barbell' },
    { name: 'Barbell Shrugs', category: 'Strength Training', muscle: 'Back', type: 'Isolation', equipment: 'Barbell' },
    { name: 'Lat Pulldown (Wide Grip)', category: 'Machine', muscle: 'Back', type: 'Compound', equipment: 'Cable' },
    { name: 'Seated Cable Row', category: 'Machine', muscle: 'Back', type: 'Compound', equipment: 'Cable' },
    { name: 'Straight Arm Pulldown', category: 'Machine', muscle: 'Back', type: 'Isolation', equipment: 'Cable' },
    { name: 'Face Pulls', category: 'Machine', muscle: 'Back', type: 'Isolation', equipment: 'Cable' },
    { name: 'Back Extensions', category: 'Machine', muscle: 'Back', type: 'Isolation', equipment: 'Bench' },
    { name: 'Pull-ups', category: 'Bodyweight', muscle: 'Back', type: 'Compound', equipment: 'Pull-up Bar' },
    { name: 'Chin-ups', category: 'Bodyweight', muscle: 'Back', type: 'Compound', equipment: 'Pull-up Bar' },
    { name: 'Inverted Rows', category: 'Bodyweight', muscle: 'Back', type: 'Compound', equipment: 'Barbell' },
    { name: 'Power Clean', category: 'Athletic', muscle: 'Back', type: 'Compound', equipment: 'Barbell' },
    { name: 'Back Squat', category: 'Strength Training', muscle: 'Legs', type: 'Compound', equipment: 'Barbell' },
    { name: 'Front Squat', category: 'Strength Training', muscle: 'Legs', type: 'Compound', equipment: 'Barbell' },
    { name: 'Romanian Deadlift', category: 'Strength Training', muscle: 'Legs', type: 'Compound', equipment: 'Barbell' },
    { name: 'Goblet Squat', category: 'Strength Training', muscle: 'Legs', type: 'Compound', equipment: 'Dumbbell' },
    { name: 'Barbell Hip Thrust', category: 'Strength Training', muscle: 'Legs', type: 'Compound', equipment: 'Barbell' },
    { name: 'Leg Press', category: 'Machine', muscle: 'Legs', type: 'Compound', equipment: 'Machine' },
    { name: 'Hack Squat Machine', category: 'Machine', muscle: 'Legs', type: 'Compound', equipment: 'Machine' },
    { name: 'Leg Extension', category: 'Machine', muscle: 'Legs', type: 'Isolation', equipment: 'Machine' },
    { name: 'Lying Leg Curl', category: 'Machine', muscle: 'Legs', type: 'Isolation', equipment: 'Machine' },
    { name: 'Seated Leg Curl', category: 'Machine', muscle: 'Legs', type: 'Isolation', equipment: 'Machine' },
    { name: 'Standing Calf Raise', category: 'Machine', muscle: 'Legs', type: 'Isolation', equipment: 'Machine' },
    { name: 'Seated Calf Raise', category: 'Machine', muscle: 'Legs', type: 'Isolation', equipment: 'Machine' },
    { name: 'Air Squats', category: 'Bodyweight', muscle: 'Legs', type: 'Compound', equipment: 'None' },
    { name: 'Bulgarian Split Squats', category: 'Bodyweight', muscle: 'Legs', type: 'Compound', equipment: 'None' },
    { name: 'Walking Lunges', category: 'Bodyweight', muscle: 'Legs', type: 'Compound', equipment: 'None' },
    { name: 'Step-ups', category: 'Bodyweight', muscle: 'Legs', type: 'Compound', equipment: 'Box' },
    { name: 'Kettlebell Swings', category: 'Athletic', muscle: 'Legs', type: 'Compound', equipment: 'Kettlebell' },
    { name: 'Box Jumps', category: 'Athletic', muscle: 'Legs', type: 'Compound', equipment: 'Box' },
    { name: 'Overhead Press', category: 'Strength Training', muscle: 'Shoulders', type: 'Compound', equipment: 'Barbell' },
    { name: 'Seated Dumbbell Press', category: 'Strength Training', muscle: 'Shoulders', type: 'Compound', equipment: 'Dumbbell' },
    { name: 'Arnold Press', category: 'Strength Training', muscle: 'Shoulders', type: 'Compound', equipment: 'Dumbbell' },
    { name: 'Dumbbell Lateral Raise', category: 'Strength Training', muscle: 'Shoulders', type: 'Isolation', equipment: 'Dumbbell' },
    { name: 'Dumbbell Front Raise', category: 'Strength Training', muscle: 'Shoulders', type: 'Isolation', equipment: 'Dumbbell' },
    { name: 'Dumbbell Rear Delt Fly', category: 'Strength Training', muscle: 'Shoulders', type: 'Isolation', equipment: 'Dumbbell' },
    { name: 'Cable Lateral Raise', category: 'Machine', muscle: 'Shoulders', type: 'Isolation', equipment: 'Cable' },
    { name: 'Machine Shoulder Press', category: 'Machine', muscle: 'Shoulders', type: 'Compound', equipment: 'Machine' },
    { name: 'Pike Push-ups', category: 'Bodyweight', muscle: 'Shoulders', type: 'Compound', equipment: 'None' },
    { name: 'Battle Ropes', category: 'Athletic', muscle: 'Shoulders', type: 'Compound', equipment: 'Ropes' },
    { name: 'Barbell Bicep Curls', category: 'Strength Training', muscle: 'Arms', type: 'Isolation', equipment: 'Barbell' },
    { name: 'Dumbbell Hammer Curls', category: 'Strength Training', muscle: 'Arms', type: 'Isolation', equipment: 'Dumbbell' },
    { name: 'Preacher Curls', category: 'Strength Training', muscle: 'Arms', type: 'Isolation', equipment: 'EZ-Bar' },
    { name: 'Incline Dumbbell Curls', category: 'Strength Training', muscle: 'Arms', type: 'Isolation', equipment: 'Dumbbell' },
    { name: 'Close Grip Bench Press', category: 'Strength Training', muscle: 'Arms', type: 'Compound', equipment: 'Barbell' },
    { name: 'Skull Crushers', category: 'Strength Training', muscle: 'Arms', type: 'Isolation', equipment: 'Barbell' },
    { name: 'Dumbbell Overhead Ext.', category: 'Strength Training', muscle: 'Arms', type: 'Isolation', equipment: 'Dumbbell' },
    { name: 'Tricep Rope Pushdown', category: 'Machine', muscle: 'Arms', type: 'Isolation', equipment: 'Cable' },
    { name: 'Cable Bicep Curls', category: 'Machine', muscle: 'Arms', type: 'Isolation', equipment: 'Cable' },
    { name: 'Bench Dips', category: 'Bodyweight', muscle: 'Arms', type: 'Compound', equipment: 'Bench' },
    { name: 'Tricep Push-ups', category: 'Bodyweight', muscle: 'Arms', type: 'Compound', equipment: 'None' },
    { name: "Farmer's Walk", category: 'Athletic', muscle: 'Arms', type: 'Compound', equipment: 'Dumbbell' },
    { name: 'Plank', category: 'Bodyweight', muscle: 'Core', type: 'Isolation', equipment: 'None' },
    { name: 'Side Plank', category: 'Bodyweight', muscle: 'Core', type: 'Isolation', equipment: 'None' },
    { name: 'Hanging Leg Raises', category: 'Bodyweight', muscle: 'Core', type: 'Isolation', equipment: 'Pull-up Bar' },
    { name: 'Bicycle Crunches', category: 'Bodyweight', muscle: 'Core', type: 'Isolation', equipment: 'None' },
    { name: 'Russian Twists', category: 'Bodyweight', muscle: 'Core', type: 'Isolation', equipment: 'None' },
    { name: 'Cable Crunch', category: 'Machine', muscle: 'Core', type: 'Isolation', equipment: 'Cable' },
    { name: 'Woodchoppers', category: 'Machine', muscle: 'Core', type: 'Isolation', equipment: 'Cable' },
    { name: 'Ab Wheel Rollouts', category: 'Athletic', muscle: 'Core', type: 'Compound', equipment: 'Ab Wheel' },
    { name: 'Medicine Ball Slams', category: 'Athletic', muscle: 'Core', type: 'Compound', equipment: 'Med Ball' },
]

const CATEGORIES = ['All', 'Strength Training', 'Bodyweight', 'Machine', 'Athletic']
const MUSCLE_GROUPS = ['All', 'Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core']
const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const EQUIP_COLORS = {
    'Barbell': { bg: '#3b4fd8', text: '#fff' },
    'Dumbbell': { bg: '#6d28d9', text: '#fff' },
    'Cable': { bg: '#0369a1', text: '#fff' },
    'Machine': { bg: '#0f766e', text: '#fff' },
    'None': { bg: '#374151', text: '#d1d5db' },
    'Pull-up Bar': { bg: '#065f46', text: '#fff' },
    'EZ-Bar': { bg: '#7c3aed', text: '#fff' },
    'Kettlebell': { bg: '#b45309', text: '#fff' },
    'Box': { bg: '#1d4ed8', text: '#fff' },
    'Ropes': { bg: '#be185d', text: '#fff' },
    'Ab Wheel': { bg: '#0e7490', text: '#fff' },
    'Med Ball': { bg: '#15803d', text: '#fff' },
    'Bench': { bg: '#92400e', text: '#fff' },
    'Parallel Bars': { bg: '#374151', text: '#d1d5db' },
}

function getInputSchema(ex) {
    const isTimeBased =
        (ex.category === 'Bodyweight' && ex.type === 'Isolation') ||
        ex.name === "Farmer's Walk" ||
        ex.name === 'Battle Ropes'
    const showWeight =
        (ex.type === 'Compound' || ex.category === 'Strength Training' || ex.category === 'Machine') &&
        !isTimeBased
    return { isTimeBased, showWeight }
}

let _uid = Date.now()
const uid = () => `${++_uid}-${Math.random().toString(36).slice(2, 7)}`

export default function WorkoutBuilder() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const [blockedDelete, setBlockedDelete] = useState(null) // { id, names } when a program in use can't be deleted
    const [searchParams, setSearchParams] = useSearchParams()
    const search = searchParams.get('q') || ''
    const setSearch = (val) => setSearchParams(val ? { q: val } : {}, { replace: true })

    const [programName, setProgramName] = useState('My Program')
    const [days, setDays] = useState([])
    const [activeDayId, setActiveDayId] = useState(null)
    const { saving, saved, track } = useSaveStatus(1500)
    const draft = useRef(null)
    useEffect(() => { draft.current = { days, programName } }, [days, programName])

    const [categoryFilter, setCategoryFilter] = useState('All')
    const [muscleFilter, setMuscleFilter] = useState('All')

    const [viewingProgramId, setViewingProgramId] = useState(null)
    const [confirmDeleteProgram, setConfirmDeleteProgram] = useState(null)
    const { pending: pendingDeleteId, schedule: scheduleDelete, undo: undoDelete } = useUndoableDelete(
        id => dispatch({ type: 'DELETE_PROGRAM', payload: id })
    )
    // Hide a program whose delete is waiting out its undo window
    const programs = state.programs.filter(p => p.id !== pendingDeleteId)
    const [viewingDayId, setViewingDayId] = useState(null)
    const builderScrollRef = useRef(null)
    const lastAddedExIdRef = useRef(null)
    const [justAdded, setJustAdded] = useState(null)
    const justAddedTimerRef = useRef(null)
    useEffect(() => () => clearTimeout(justAddedTimerRef.current), [])

    const viewingProgram = viewingProgramId
        ? programs.find(p => p.id === viewingProgramId) ?? null
        : null

    const activeDay = days.find(d => d.id === activeDayId) ?? null

    const filteredLibrary = EXERCISE_LIBRARY.filter(ex => {
        const matchCat = categoryFilter === 'All' || ex.category === categoryFilter
        const matchMuscle = muscleFilter === 'All' || ex.muscle === muscleFilter
        const matchSearch = search.trim() === '' || ex.name.toLowerCase().includes(search.toLowerCase())
        return matchCat && matchMuscle && matchSearch
    })

    const addDay = () => {
        const usedDays = days.map(d => d.day)
        const nextDay = DAYS_OF_WEEK.find(d => !usedDays.includes(d)) ?? 'Monday'
        const newDay = { id: `day-${Date.now()}`, day: nextDay, label: '', exercises: [] }
        setDays(prev => [...prev, newDay])
        setActiveDayId(newDay.id)
    }

    const removeDay = (dayId) => {
        const updated = days.filter(d => d.id !== dayId)
        setDays(updated)
        if (activeDayId === dayId) setActiveDayId(updated[0]?.id ?? null)
    }

    const updateDay = (dayId, field, value) => {
        setDays(prev => prev.map(d => d.id === dayId ? { ...d, [field]: value } : d))
    }

    const addExercise = (ex) => {
        if (!activeDayId) return
        const { isTimeBased, showWeight } = getInputSchema(ex)
        const defaultSet = {
            id: `set-${uid()}`,
            ...(isTimeBased ? { duration: 30 } : { reps: 10, ...(showWeight ? { weight: '' } : {}) }),
        }
        const newEx = {
            id: `ex-${uid()}`,
            name: ex.name, muscle: ex.muscle, category: ex.category,
            type: ex.type, equipment: ex.equipment, isTimeBased, showWeight,
            sets: [defaultSet],
        }
        lastAddedExIdRef.current = newEx.id
        setDays(prev => prev.map(d =>
            d.id === activeDayId ? { ...d, exercises: [...d.exercises, newEx] } : d
        ))
        // On phones the builder sits below the library, so confirm on the tapped button itself
        setJustAdded(ex.name)
        clearTimeout(justAddedTimerRef.current)
        justAddedTimerRef.current = setTimeout(() => setJustAdded(null), 1200)
    }

    useEffect(() => {
        const targetId = lastAddedExIdRef.current
        if (!targetId || !builderScrollRef.current) return
        const el = builderScrollRef.current.querySelector(`[data-ex-id="${targetId}"]`)
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'end' })
        }
        lastAddedExIdRef.current = null
    }, [activeDay?.exercises?.length])

    const removeExercise = (exId) => {
        setDays(prev => prev.map(d =>
            d.id === activeDayId ? { ...d, exercises: d.exercises.filter(e => e.id !== exId) } : d
        ))
    }

    const addSet = (exId) => {
        setDays(prev => prev.map(d => {
            if (d.id !== activeDayId) return d
            return {
                ...d,
                exercises: d.exercises.map(ex => {
                    if (ex.id !== exId) return ex
                    const last = ex.sets[ex.sets.length - 1] ?? {}
                    const newSet = {
                        id: `set-${uid()}`,
                        ...(ex.isTimeBased
                            ? { duration: last.duration ?? 30 }
                            : { reps: last.reps ?? 10, ...(ex.showWeight ? { weight: last.weight ?? '' } : {}) }
                        ),
                    }
                    return { ...ex, sets: [...ex.sets, newSet] }
                })
            }
        }))
    }

    const removeSet = (exId, setId) => {
        setDays(prev => prev.map(d => {
            if (d.id !== activeDayId) return d
            return {
                ...d,
                exercises: d.exercises.map(ex => {
                    if (ex.id !== exId || ex.sets.length <= 1) return ex
                    return { ...ex, sets: ex.sets.filter(s => s.id !== setId) }
                })
            }
        }))
    }

    const updateSet = (exId, setId, field, value) => {
        setDays(prev => prev.map(d => {
            if (d.id !== activeDayId) return d
            return {
                ...d,
                exercises: d.exercises.map(ex => {
                    if (ex.id !== exId) return ex
                    return { ...ex, sets: ex.sets.map(s => s.id === setId ? { ...s, [field]: value } : s) }
                })
            }
        }))
    }

    const handleSave = () => {
        if (saving || saved || !programName.trim() || days.length === 0) return
        track(dispatch({
            type: 'ADD_PROGRAM',
            payload: {
                id: generateUuid(),
                name: programName.trim(),
                createdAt: todayISO(),
                createdBy: user?.id ?? null,
                days,
            }
        }), null, () => {
            // changes made since pressing Save aren't in the saved program: keep them on screen
            if (draft.current.days !== days || draft.current.programName !== programName) return
            setDays([])
            setActiveDayId(null)
            setProgramName('My Program')
        })
    }

    const totalExercises = days.reduce((acc, d) => acc + d.exercises.length, 0)

    return (
        <PageContainer>
            <PageHeader
                title="Workout"
                accentTitle="Builder"
                subtitle={`${programs.length} saved program${programs.length !== 1 ? 's' : ''} · Assign to PT members after saving`}
            />

            <div className="wb-workspace">
                {/* LEFT: Exercise Library */}
                <Card title="Exercise Library" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                    <div style={{ position: 'relative', marginBottom: 'var(--space-3)' }}>
                        <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                        <input
                            className="input input-sm"
                            placeholder="Search exercises…"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            style={{ paddingLeft: 32 }}
                        />
                    </div>

                    <FormGrid cols={2} style={{ marginBottom: 'var(--space-3)', gap: 'var(--space-3)' }}>
                        <FormField label="Category">
                            <Select size="sm" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
                                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                            </Select>
                        </FormField>
                        <FormField label="Muscle">
                            <Select size="sm" value={muscleFilter} onChange={e => setMuscleFilter(e.target.value)}>
                                {MUSCLE_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
                            </Select>
                        </FormField>
                    </FormGrid>

                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginBottom: 'var(--space-2)' }}>
                        {filteredLibrary.length} exercise{filteredLibrary.length !== 1 ? 's' : ''}
                        {!activeDayId && days.length === 0 && (
                            <span style={{ color: 'var(--warning)', marginLeft: 8 }}>← Add a day first</span>
                        )}
                    </p>

                    <div className="wb-scroll-area" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: 4 }}>
                        {filteredLibrary.length === 0 ? (
                            <EmptyState variant="plain" compact description="No exercises match." />
                        ) : filteredLibrary.map(ex => {
                            const ec = EQUIP_COLORS[ex.equipment] ?? EQUIP_COLORS['None']
                            return (
                                <div
                                    key={ex.name}
                                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', gap: 10, transition: 'border-color 0.15s' }}
                                    onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--accent)'}
                                    onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
                                >
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <p style={{ fontWeight: 600, fontSize: 'var(--text-sm)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ex.name}</p>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                                            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{ex.muscle}</span>
                                            <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 4, background: ec.bg, color: ec.text }}>{ex.equipment}</span>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => addExercise(ex)}
                                        disabled={!activeDayId}
                                        title={activeDayId ? `Add to ${activeDay?.label || activeDay?.day}` : 'Select a day first'}
                                        aria-label={justAdded === ex.name ? `Added ${ex.name} to ${activeDay?.label || activeDay?.day}` : `Add ${ex.name}`}
                                        style={{ width: 28, height: 28, borderRadius: '50%', background: justAdded === ex.name ? 'var(--success)' : activeDayId ? 'var(--accent)' : 'var(--bg-card)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: activeDayId ? 'pointer' : 'not-allowed', flexShrink: 0, transition: 'transform 0.15s, opacity 0.15s', opacity: activeDayId ? 1 : 0.35 }}
                                    >
                                        {justAdded === ex.name ? <Check size={15} color="#fff" /> : <Plus size={15} color="#fff" />}
                                    </button>
                                </div>
                            )
                        })}
                    </div>
                </Card>

                {/* RIGHT: Program Builder */}
                <Card style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 'var(--space-4)', marginBottom: 'var(--space-5)', flexWrap: 'wrap', flexShrink: 0 }}>
                        <FormField label="Program Name" style={{ flex: 1, minWidth: 200 }}>
                            <input className="input" value={programName} onChange={e => setProgramName(e.target.value)} placeholder="e.g. PPL Hypertrophy" id="program-name" style={{ fontSize: 'var(--text-base)', fontWeight: 600 }} />
                        </FormField>
                        {days.length > 0 && (
                            <button
                                className={`btn btn-sm ${saved ? 'btn-secondary' : 'btn-primary'}`}
                                onClick={handleSave}
                                disabled={saving || saved}
                                style={{ minWidth: 180 }}
                            >
                                <Save size={15} />
                                {saving ? 'Saving…' : saved ? '✓ Saved!' : `Save Program (${days.length} days)`}
                            </button>
                        )}
                    </div>

                    <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', marginBottom: 'var(--space-5)', paddingBottom: 'var(--space-4)', flexShrink: 0 }}>
                        {days.map(day => (
                            <div
                                key={day.id}
                                onClick={() => setActiveDayId(day.id)}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: 6,
                                    padding: '6px 12px 6px 14px', borderRadius: 'var(--radius-full)',
                                    background: day.id === activeDayId ? 'var(--accent)' : 'var(--bg-input)',
                                    border: `2px solid ${day.id === activeDayId ? 'var(--accent)' : 'var(--border)'}`,
                                    cursor: 'pointer', transition: 'all 0.18s ease', userSelect: 'none',
                                }}
                            >
                                <Calendar size={13} color={day.id === activeDayId ? '#fff' : 'var(--text-muted)'} />
                                <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: day.id === activeDayId ? '#fff' : 'var(--text-primary)' }}>
                                    {day.day.slice(0, 3)}{day.label ? `: ${day.label}` : ''}
                                </span>
                                {day.exercises.length > 0 && (
                                    <span style={{ fontSize: 9, background: day.id === activeDayId ? 'rgba(255,255,255,0.25)' : 'var(--accent)', color: '#fff', borderRadius: 999, padding: '1px 6px', fontWeight: 700 }}>
                                        {day.exercises.length}
                                    </span>
                                )}
                                <button
                                    onClick={e => { e.stopPropagation(); removeDay(day.id) }}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', color: day.id === activeDayId ? 'rgba(255,255,255,0.7)' : 'var(--text-muted)', marginLeft: 2 }}
                                >
                                    <X size={12} />
                                </button>
                            </div>
                        ))}
                        <button className="btn btn-secondary btn-sm" onClick={addDay} style={{ borderStyle: 'dashed' }}>
                            <Plus size={14} /> Add Day
                        </button>
                    </div>

                    <div ref={builderScrollRef} className="wb-scroll-area" style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: 4 }}>
                        {days.length === 0 && (
                            <EmptyState
                                variant="dashed"
                                icon={<Calendar size={32} />}
                                title="No days yet"
                                description="Click Add Day above to start building your program."
                            />
                        )}

                        {activeDay && (
                            <div>
                                <div style={{ display: 'flex', gap: 'var(--space-3)', marginBottom: 'var(--space-5)', flexWrap: 'wrap' }}>
                                    <FormField label="Day of Week">
                                        <Select size="sm" value={activeDay.day} onChange={e => updateDay(activeDayId, 'day', e.target.value)} style={{ minWidth: 140 }}>
                                            {DAYS_OF_WEEK.map(d => <option key={d}>{d}</option>)}
                                        </Select>
                                    </FormField>
                                    <FormField label="Session Name" style={{ flex: 1, minWidth: 160 }}>
                                        <input
                                            className="input input-sm"
                                            placeholder="e.g. Push Day, Legs, Upper Body…"
                                            value={activeDay.label}
                                            onChange={e => updateDay(activeDayId, 'label', e.target.value)}
                                        />
                                    </FormField>
                                </div>

                                {activeDay.exercises.length === 0 ? (
                                    <EmptyState
                                        variant="dashed"
                                        compact
                                        icon={<Dumbbell size={24} />}
                                        description="Click + on any exercise in the library to add it here."
                                    />
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                                        {activeDay.exercises.map((ex, exIdx) => {
                                            const ec = EQUIP_COLORS[ex.equipment] ?? EQUIP_COLORS['None']
                                            const gridCols = ex.isTimeBased
                                                ? '28px 1fr 28px'
                                                : ex.showWeight
                                                    ? '28px 1fr 1fr 28px'
                                                    : '28px 1fr 28px'

                                            return (
                                                <div key={ex.id} data-ex-id={ex.id} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', overflow: 'hidden' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderBottom: '1px solid var(--border)', background: 'var(--bg-card)' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                                            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', fontWeight: 700, minWidth: 24 }}>#{exIdx + 1}</span>
                                                            <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{ex.name}</span>
                                                            <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: ec.bg, color: ec.text }}>{ex.equipment}</span>
                                                            <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: ex.isTimeBased ? '#064e3b' : ex.type === 'Compound' ? '#1e3a5f' : '#3b1d60', color: '#fff' }}>
                                                                {ex.isTimeBased ? '⏱ Timed' : ex.type}
                                                            </span>
                                                            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{ex.muscle}</span>
                                                        </div>
                                                        <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => removeExercise(ex.id)}>
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </div>

                                                    <div style={{ padding: '10px 14px' }}>
                                                        <div style={{ display: 'grid', gridTemplateColumns: gridCols, gap: 8, marginBottom: 6 }}>
                                                            <span style={thStyle}>Set</span>
                                                            {ex.isTimeBased ? <span style={thStyle}>Time (s)</span> : <span style={thStyle}>Reps</span>}
                                                            {ex.showWeight && !ex.isTimeBased && <span style={thStyle}>Weight (kg)</span>}
                                                            <span />
                                                        </div>

                                                        {ex.sets.map((set, si) => (
                                                            <div key={set.id} style={{ display: 'grid', gridTemplateColumns: gridCols, gap: 8, marginBottom: 6, alignItems: 'center' }}>
                                                                <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'center' }}>{si + 1}</span>

                                                                {ex.isTimeBased ? (
                                                                    <input type="number" className="input input-sm" style={{ textAlign: 'center' }}
                                                                        value={set.duration ?? 30} min={5}
                                                                        onChange={e => updateSet(ex.id, set.id, 'duration', e.target.value)} />
                                                                ) : (
                                                                    <input type="number" className="input input-sm" style={{ textAlign: 'center' }}
                                                                        value={set.reps ?? 10} min={1}
                                                                        onChange={e => updateSet(ex.id, set.id, 'reps', e.target.value)} />
                                                                )}

                                                                {ex.showWeight && !ex.isTimeBased && (
                                                                    <input type="text" className="input input-sm" style={{ textAlign: 'center' }}
                                                                        value={set.weight ?? ''} placeholder="kg"
                                                                        onChange={e => updateSet(ex.id, set.id, 'weight', e.target.value)} />
                                                                )}

                                                                <button
                                                                    onClick={() => removeSet(ex.id, set.id)}
                                                                    disabled={ex.sets.length <= 1}
                                                                    style={{ background: 'none', border: 'none', color: ex.sets.length <= 1 ? 'var(--border)' : 'var(--danger)', cursor: ex.sets.length <= 1 ? 'default' : 'pointer', display: 'flex', justifyContent: 'center', padding: 0 }}
                                                                >
                                                                    <Minus size={14} />
                                                                </button>
                                                            </div>
                                                        ))}

                                                        <button className="btn btn-secondary btn-sm" onClick={() => addSet(ex.id)} style={{ marginTop: 4 }}>
                                                            <Plus size={13} /> Add Set
                                                        </button>
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>
                                )}

                                {activeDay.exercises.length > 0 && (
                                    <div style={{ marginTop: 'var(--space-4)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--space-3) var(--space-4)', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                        <span>{activeDay.exercises.length} exercise{activeDay.exercises.length !== 1 ? 's' : ''} · {activeDay.exercises.reduce((a, e) => a + e.sets.length, 0)} total sets</span>
                                        <span>Program total: {days.length} day{days.length !== 1 ? 's' : ''} · {totalExercises} exercises</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </Card>
            </div>

            {programs.length > 0 && (
                <div>
                    <h2 style={{ fontWeight: 700, fontSize: 'var(--text-lg)', marginBottom: 'var(--space-4)' }}>
                        Saved Programs
                    </h2>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 'var(--space-4)', alignItems: 'stretch' }}>
                        {programs.map(prog => {
                            const totalEx = prog.days.reduce((a, d) => a + d.exercises.length, 0)
                            // Only the creator may delete (also enforced by RLS); old programs with no creator are owner-only
                            const isMine = !!prog.createdBy && prog.createdBy === user?.id
                            const creatorName = isMine ? 'you' : state.trainers.find(t => t.profileId === prog.createdBy)?.name
                            const handleDelete = () => {
                                // Deleting would unlink members (possibly another trainer's) from their program
                                const users = state.members.filter(m => m.assignedProgramId === prog.id)
                                if (users.length) setBlockedDelete({ id: prog.id, names: users.map(m => m.name) })
                                else setConfirmDeleteProgram(prog)
                            }
                            return (
                                <Card variant="interactive" key={prog.id} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                                        <div style={{ width: 44, height: 44, borderRadius: 'var(--radius-md)', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                            <Dumbbell size={20} color="#fff" />
                                        </div>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <p style={{ fontWeight: 700, fontSize: 'var(--text-base)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{prog.name}</p>
                                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 2 }}>
                                                {prog.days.length} day{prog.days.length !== 1 ? 's' : ''}/week &middot; {totalEx} exercises &middot; {prog.createdAt}
                                            </p>
                                            {creatorName && (
                                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: 2 }}>by {creatorName}</p>
                                            )}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                        {prog.days.map(day => (
                                            <span key={day.id} style={{ fontSize: 10, padding: '3px 9px', borderRadius: 999, background: 'var(--bg-input)', border: '1px solid var(--border)', fontWeight: 600, color: 'var(--text-secondary)' }}>
                                                {day.day.slice(0, 3)}{day.label ? `: ${day.label}` : ''}
                                                <span style={{ opacity: 0.6, marginLeft: 4 }}>({day.exercises.length})</span>
                                            </span>
                                        ))}
                                    </div>
                                    <FormActions style={{ marginTop: 'auto' }}>
                                        <button
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => { setViewingProgramId(prog.id); setViewingDayId(prog.days[0]?.id ?? null) }}
                                        >
                                            <Eye size={13} /> View
                                        </button>
                                        {isMine && (
                                            <button
                                                className="btn btn-danger-outline btn-sm"
                                                aria-label={`Delete ${prog.name}`}
                                                onClick={handleDelete}
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        )}
                                    </FormActions>
                                    {blockedDelete?.id === prog.id && (
                                        <p role="alert" style={{ fontSize: 'var(--text-xs)', color: 'var(--danger)' }}>
                                            Can&apos;t delete: assigned to {blockedDelete.names.slice(0, 3).join(', ')}
                                            {blockedDelete.names.length > 3 ? ` and ${blockedDelete.names.length - 3} more` : ''}.
                                            {' '}Assign {blockedDelete.names.length === 1 ? 'them' : 'each of them'} a different program first.
                                        </p>
                                    )}
                                </Card>
                            )
                        })}
                    </div>
                </div>
            )}

            <Modal isOpen={!!viewingProgram} onClose={() => { setViewingProgramId(null); setViewingDayId(null) }} title={viewingProgram?.name ?? ''} className="modal-content--wide">
                {viewingProgram && (() => {
                    const vProg = viewingProgram
                    const activeDayIdV = viewingDayId ?? vProg.days[0]?.id
                    const activeViewDay = vProg.days.find(d => d.id === activeDayIdV) ?? vProg.days[0]
                    return (
                        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', paddingBottom: 'var(--space-3)', marginBottom: 'var(--space-3)', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                                {vProg.days.map(day => (
                                    <button key={day.id} onClick={() => setViewingDayId(day.id)}
                                        style={{
                                            display: 'inline-flex', alignItems: 'center', gap: 5,
                                            fontSize: 11, padding: '5px 14px', borderRadius: 999, fontWeight: 700, cursor: 'pointer',
                                            border: `2px solid ${day.id === activeDayIdV ? 'var(--accent)' : 'var(--border)'}`,
                                            background: day.id === activeDayIdV ? 'var(--accent)' : 'var(--bg-input)',
                                            color: day.id === activeDayIdV ? '#fff' : 'var(--text-primary)',
                                            transition: 'all 0.15s',
                                        }}>
                                        <Calendar size={11} />
                                        {day.day.slice(0, 3)}{day.label ? `: ${day.label}` : ''}
                                        <span style={{ opacity: 0.75, marginLeft: 3 }}>({day.exercises.length})</span>
                                    </button>
                                ))}
                            </div>

                            {activeViewDay && (
                                <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', paddingRight: 4 }}>
                                    {activeViewDay.exercises.length === 0 ? (
                                        <EmptyState variant="plain" compact description="No exercises in this session." />
                                    ) : activeViewDay.exercises.map((ex, exIdx) => {
                                        const ec = EQUIP_COLORS[ex.equipment] ?? EQUIP_COLORS['None']
                                        const hasWeight = ex.showWeight && !ex.isTimeBased
                                        const gridCols = ex.isTimeBased
                                            ? '36px 1fr'
                                            : hasWeight ? '36px 1fr 1fr' : '36px 1fr'
                                        return (
                                            <div key={`vex-${exIdx}`} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', overflow: 'hidden', flexShrink: 0 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 16px', borderBottom: '1px solid var(--border)', background: 'var(--bg-card)' }}>
                                                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', fontWeight: 700, minWidth: 24 }}>#{exIdx + 1}</span>
                                                    <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{ex.name}</span>
                                                    <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: ec.bg, color: ec.text }}>{ex.equipment}</span>
                                                    <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: ex.isTimeBased ? '#064e3b' : ex.type === 'Compound' ? '#1e3a5f' : '#3b1d60', color: '#fff' }}>
                                                        {ex.isTimeBased ? '⏱ Timed' : ex.type}
                                                    </span>
                                                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{ex.muscle}</span>
                                                    <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>
                                                        {ex.sets.length} set{ex.sets.length !== 1 ? 's' : ''}
                                                    </span>
                                                </div>

                                                <div style={{ padding: '12px 16px' }}>
                                                    <div style={{ display: 'grid', gridTemplateColumns: gridCols, gap: 8, marginBottom: 8 }}>
                                                        <span style={thStyle}>SET</span>
                                                        {ex.isTimeBased
                                                            ? <span style={{ ...thStyle, textAlign: 'center' }}>TIME (s)</span>
                                                            : <span style={{ ...thStyle, textAlign: 'center' }}>REPS</span>}
                                                        {hasWeight && <span style={{ ...thStyle, textAlign: 'center' }}>WEIGHT (KG)</span>}
                                                    </div>
                                                    {ex.sets.map((set, si) => (
                                                        <div key={`vex${exIdx}-s${si}`} style={{ display: 'grid', gridTemplateColumns: gridCols, gap: 8, marginBottom: 6, alignItems: 'center' }}>
                                                            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'center' }}>{si + 1}</span>
                                                            <span style={{ textAlign: 'center', background: 'var(--bg-card)', borderRadius: 'var(--radius-sm)', padding: '7px 0', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                                                                {ex.isTimeBased ? `${set.duration ?? 30}s` : (set.reps ?? 10)}
                                                            </span>
                                                            {hasWeight && (
                                                                <span style={{ textAlign: 'center', background: 'var(--bg-card)', borderRadius: 'var(--radius-sm)', padding: '7px 0', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                                                                    {set.weight && set.weight !== '' ? `${set.weight} kg` : '— kg'}
                                                                </span>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )
                                    })}

                                    <div style={{ flexShrink: 0, marginTop: 'var(--space-1)', padding: 'var(--space-3) var(--space-4)', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                                        <span>{activeViewDay.exercises.length} exercise{activeViewDay.exercises.length !== 1 ? 's' : ''} · {activeViewDay.exercises.reduce((a, e) => a + e.sets.length, 0)} total sets</span>
                                        <span>{vProg.days.length} day{vProg.days.length !== 1 ? 's' : ''}/week · {vProg.days.reduce((a, d) => a + d.exercises.length, 0)} total exercises</span>
                                    </div>
                                </div>
                            )}
                        </div>
                    )
                })()}
            </Modal>
            <Modal isOpen={!!confirmDeleteProgram} onClose={() => setConfirmDeleteProgram(null)} title="Delete Program">
                <div className="ui-form">
                    <p style={{ marginBottom: 'var(--space-4)', color: 'var(--text-secondary)' }}>
                        Delete <strong style={{ color: 'var(--text-primary)' }}>{confirmDeleteProgram?.name}</strong>? You can undo for a few seconds afterwards.
                    </p>
                    <div className="ui-form-actions ui-form-actions--end ui-form-actions--bordered">
                        <button className="btn btn-secondary btn-sm" onClick={() => setConfirmDeleteProgram(null)}>Cancel</button>
                        <button className="btn btn-danger btn-sm" onClick={() => { scheduleDelete(confirmDeleteProgram.id); setConfirmDeleteProgram(null) }}>Delete Program</button>
                    </div>
                </div>
            </Modal>

            {pendingDeleteId && (
                <div role="status" style={{ position: 'fixed', bottom: 'var(--space-6)', left: '50%', transform: 'translateX(-50%)', zIndex: 400, display: 'flex', alignItems: 'center', gap: 'var(--space-4)', padding: 'var(--space-3) var(--space-4)', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)', fontSize: 'var(--text-sm)' }}>
                    Program deleted
                    <button className="btn btn-secondary btn-sm" onClick={undoDelete}>Undo</button>
                </div>
            )}
        </PageContainer>
    )
}

const thStyle = {
    fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase',
    fontWeight: 700, letterSpacing: '0.05em',
}
