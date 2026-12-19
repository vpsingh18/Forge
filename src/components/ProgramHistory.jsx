import { useState } from 'react'
import { ChevronDown, ChevronRight, CheckCircle2 } from 'lucide-react'
import { formatDate } from '../utils/helpers'

// Read-only list of a member's previously assigned programs (archived workouts), newest first.
// Shared by the trainer's Assign Program pop-up and the member's Workout Log.
export default function ProgramHistory({ history, programs = [], trainers = [] }) {
    const [openKey, setOpenKey] = useState(null)

    // One entry per assignment: workouts archived together share programId + archivedAt
    const groups = Object.values(history.reduce((acc, w) => {
        const key = `${w.programId || w.name}|${w.archivedAt}`
        ;(acc[key] ||= { key, programId: w.programId, programName: w.programName, archivedAt: w.archivedAt, trainerId: w.trainerId, from: w.createdAt, workouts: [] }).workouts.push(w)
        if (w.createdAt && (!acc[key].from || w.createdAt < acc[key].from)) acc[key].from = w.createdAt
        return acc
    }, {})).sort((a, b) => (b.archivedAt || '').localeCompare(a.archivedAt || ''))

    if (!groups.length) return null

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            {groups.map(g => {
                const name = g.programName || programs.find(p => p.id === g.programId)?.name || 'Previous program'
                const trainer = trainers.find(t => t.id === g.trainerId)?.name
                const exercises = g.workouts.flatMap(w => w.exercises || [])
                const done = exercises.filter(e => e.completed).length
                const isOpen = openKey === g.key
                return (
                    <div key={g.key} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--bg-input)' }}>
                        <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() => setOpenKey(isOpen ? null : g.key)}
                            style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '10px 12px', background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}
                        >
                            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                    {g.from ? formatDate(g.from) : '—'} – {formatDate(g.archivedAt)}
                                    {trainer ? ` · by ${trainer}` : ''}
                                    {` · ${g.workouts.length} day${g.workouts.length === 1 ? '' : 's'} · ${done}/${exercises.length} exercises done`}
                                </div>
                            </div>
                        </button>
                        {isOpen && (
                            <div style={{ padding: '0 12px 12px 36px', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                                {g.workouts.map(w => (
                                    <div key={w.id}>
                                        <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>
                                            {w.day} · {w.name}
                                        </div>
                                        {(w.exercises || []).length === 0 ? (
                                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>No exercises</div>
                                        ) : (w.exercises || []).map(ex => (
                                            <div key={ex.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-xs)', padding: '2px 0' }}>
                                                <CheckCircle2 size={12} color={ex.completed ? 'var(--success)' : 'var(--border-light)'} aria-label={ex.completed ? 'Done' : 'Not done'} />
                                                <span style={{ flex: 1 }}>{ex.name}</span>
                                                <span style={{ color: 'var(--text-muted)' }}>{ex.sets}×{ex.reps}</span>
                                            </div>
                                        ))}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )
            })}
        </div>
    )
}
