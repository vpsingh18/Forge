import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Save, Pencil, ChevronDown, ChevronUp, CheckCircle2, Calendar, CalendarDays, Clock } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { getStatusTag, findCurrentTrainer, computeMemberStatus, sessionDisplay, sortSessionsNewestFirst } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, Avatar, EmptyState, FormField, FormGrid, FormActions, ActionToolbar } from '../../components/ui'
import Badge from '../../components/Badge'
import Modal from '../../components/Modal'

export default function Clients() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const [searchParams, setSearchParams] = useSearchParams()
    const search = searchParams.get('q') || ''
    const setSearch = (val) => setSearchParams(val ? { q: val } : {}, { replace: true })
    const [typeFilter, setTypeFilter] = useState('all')

    const trainerData = findCurrentTrainer(state.trainers, user)
    // PT clients first; sort is stable so existing order holds within each group
    const myClients = state.members.filter(m => m.trainerId === trainerData?.id)
        .sort((a, b) => (b.membershipType === 'pt') - (a.membershipType === 'pt'))
    const filteredClients = myClients.filter(c => {
        const q = search.trim().toLowerCase()
        const matchSearch = !q ||
            c.name?.toLowerCase().includes(q) ||
            c.email?.toLowerCase().includes(q) ||
            c.goal?.toLowerCase().includes(q)
        const matchType = typeFilter === 'all' || c.membershipType === typeFilter
        return matchSearch && matchType
    })

    const [editingClient, setEditingClient] = useState(null)
    const [form, setForm] = useState({})
    const [saved, setSaved] = useState(false)

    const [programClient, setProgramClient] = useState(null)
    const [selectedProgId, setSelectedProgId] = useState(null)
    const [expandedProgId, setExpandedProgId] = useState(null)
    const [assignSaved, setAssignSaved] = useState(false)
    const [historyClient, setHistoryClient] = useState(null)
    const clientSessions = historyClient
        ? sortSessionsNewestFirst((state.sessions || []).filter(s => s.memberId === historyClient.id))
        : []

    function openEdit(client) {
        setEditingClient(client)
        setForm({
            height: client.height ?? '',
            weight: client.weight ?? '',
            bmi: client.bmi ?? '',
            bodyFat: client.bodyFat ?? '',
            fatFreeWeight: client.fatFreeWeight ?? '',
            visceralFat: client.visceralFat ?? '',
            muscleMass: client.muscleMass ?? '',
            boneMass: client.boneMass ?? '',
            bodyWater: client.bodyWater ?? '',
        })
        setSaved(false)
    }

    function closeEdit() {
        setEditingClient(null)
        setForm({})
        setSaved(false)
    }

    function handleChange(e) {
        setForm(prev => ({ ...prev, [e.target.name]: e.target.value }))
    }

    function handleSave() {
        const num = (key) => form[key] !== '' ? parseFloat(form[key]) : undefined
        dispatch({
            type: 'UPDATE_MEMBER',
            payload: {
                id: editingClient.id,
                height: num('height'),
                weight: num('weight'),
                bmi: num('bmi'),
                bodyFat: num('bodyFat'),
                fatFreeWeight: num('fatFreeWeight'),
                visceralFat: num('visceralFat'),
                muscleMass: num('muscleMass'),
                boneMass: num('boneMass'),
                bodyWater: num('bodyWater'),
            }
        })
        setSaved(true)
        setTimeout(closeEdit, 500)
    }

    function openProgramModal(client) {
        setProgramClient(client)
        setSelectedProgId(client.assignedProgramId ?? null)
        setExpandedProgId(null)
        setAssignSaved(false)
    }

    function closeProgramModal() {
        setProgramClient(null)
        setSelectedProgId(null)
        setExpandedProgId(null)
        setAssignSaved(false)
    }

    function handleAssignProgram() {
        if (!selectedProgId) return
        const program = state.programs.find(p => p.id === selectedProgId)
        if (!program) return
        dispatch({
            type: 'ASSIGN_PROGRAM_TO_MEMBER',
            payload: {
                memberId: programClient.id,
                trainerId: trainerData?.id || null,
                program,
            }
        })
        setAssignSaved(true)
        setTimeout(closeProgramModal, 800)
    }

    const fields = [
        { key: 'height', label: 'Height', unit: 'cm', placeholder: '178' },
        { key: 'weight', label: 'Body Weight', unit: 'kg', placeholder: '75' },
        { key: 'bmi', label: 'BMI', unit: '', placeholder: '22.4' },
        { key: 'bodyFat', label: 'Body Fat', unit: '%', placeholder: '18.5' },
        { key: 'fatFreeWeight', label: 'Fat-Free Weight', unit: 'kg', placeholder: '61.5' },
        { key: 'visceralFat', label: 'Visceral Fat', unit: 'level', placeholder: '7' },
        { key: 'muscleMass', label: 'Muscle Mass', unit: 'kg', placeholder: '35' },
        { key: 'boneMass', label: 'Bone Mass', unit: 'kg', placeholder: '3.2' },
        { key: 'bodyWater', label: 'Body Water', unit: '%', placeholder: '55' },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="My"
                accentTitle="Clients"
                subtitle={`${myClients.length} client${myClients.length !== 1 ? 's' : ''} · ${myClients.filter(c => c.membershipType === 'pt').length} on Personal Training`}
            />

            {myClients.length === 0 ? (
                <EmptyState title="No clients assigned yet." />
            ) : (
                <>
                    <ActionToolbar
                        wrapped
                        searchValue={search}
                        onSearchChange={setSearch}
                        searchPlaceholder="Search clients by name, email, or goal..."
                        filters={[
                            { value: 'all', label: 'All' },
                            { value: 'pt', label: 'PT' },
                            { value: 'regular', label: 'Regular' },
                        ]}
                        activeFilter={typeFilter}
                        onFilterChange={setTypeFilter}
                    />

                    {filteredClients.length === 0 ? (
                        <EmptyState title="No clients match your search." />
                    ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 'var(--space-5)', alignItems: 'stretch' }}>
                    {filteredClients.map(client => {
                        const assignedProg = state.programs.find(p => p.id === client.assignedProgramId)
                        const effectiveStatus = computeMemberStatus(client.expiryDate, client.status)

                        return (
                            <Card
                                variant="interactive"
                                key={client.id}
                                style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', height: '100%' }}
                            >
                                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-3)' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                        <Avatar name={client.name} size="lg" />
                                        <div>
                                            <p style={{ fontWeight: 700, fontSize: 'var(--text-base)', lineHeight: 1.3 }}>{client.name}</p>
                                            <span
                                                className={`tag ${client.membershipType === 'pt' ? 'tag-info' : ''}`}
                                                style={{
                                                    marginTop: 4,
                                                    background: client.membershipType === 'pt' ? undefined : 'var(--bg-input)',
                                                    color: client.membershipType === 'pt' ? undefined : 'var(--text-muted)',
                                                }}
                                            >
                                                {client.membershipType === 'pt' ? 'PT Member' : 'Regular Member'}
                                            </span>
                                        </div>
                                    </div>
                                    <span className={`tag ${getStatusTag(effectiveStatus)}`}>{effectiveStatus}</span>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--space-2)', textAlign: 'center' }}>
                                    {[
                                        { label: 'Age', value: client.age },
                                        { label: 'Weight', value: `${client.weight}kg` },
                                        { label: 'Height', value: `${client.height}cm` },
                                    ].map(({ label, value }) => (
                                        <div key={label} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-2)' }}>
                                            <div style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{value}</div>
                                            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{label}</div>
                                        </div>
                                    ))}
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)', paddingTop: 'var(--space-3)', borderTop: '1px solid var(--border)' }}>
                                    <div>
                                        <p className="ui-form-label">Goal</p>
                                        <p style={{ fontWeight: 600, fontSize: 'var(--text-sm)', marginTop: 3 }}>{client.goal}</p>
                                    </div>
                                    <div style={{ minWidth: 0 }}>
                                        <p className="ui-form-label">Program</p>
                                        <p style={{ fontSize: 'var(--text-sm)', marginTop: 3, fontWeight: assignedProg ? 600 : 400, color: assignedProg ? 'var(--accent)' : 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {assignedProg ? assignedProg.name : '—'}
                                        </p>
                                    </div>
                                </div>

                                <div style={{ minHeight: 24, display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                                    {client.badges.map(b => <Badge key={b} badgeId={b} size="sm" />)}
                                </div>

                                <div style={{ marginTop: 'auto', paddingTop: 'var(--space-3)', display: 'grid', gridTemplateColumns: `repeat(${client.membershipType === 'pt' ? 3 : 2}, 1fr)`, gap: 'var(--space-2)' }}>
                                    {client.membershipType === 'pt' && (
                                        <button className="btn btn-secondary btn-sm" style={{ justifyContent: 'center' }} onClick={() => setHistoryClient(client)}>
                                            <CalendarDays size={13} /> Sessions
                                        </button>
                                    )}
                                    <button className="btn btn-secondary btn-sm" style={{ justifyContent: 'center' }} onClick={() => openEdit(client)}>
                                        <Pencil size={13} /> Edit
                                    </button>
                                    <button className="btn btn-primary btn-sm" style={{ justifyContent: 'center', whiteSpace: 'nowrap' }} onClick={() => openProgramModal(client)}>
                                        <Calendar size={13} />
                                        {assignedProg ? 'Change Program' : 'Assign Program'}
                                    </button>
                                </div>
                            </Card>
                        )
                    })}
                </div>
                    )}
                </>
            )}

            {/* Body Composition Modal */}
            <Modal isOpen={!!historyClient} onClose={() => setHistoryClient(null)} title={`PT Sessions — ${historyClient?.name}`}>
                {clientSessions.length === 0 ? (
                    <EmptyState variant="plain" compact description="No sessions booked yet." />
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', maxHeight: '60vh', overflowY: 'auto', paddingRight: 4 }}>
                        {clientSessions.map(s => {
                            const display = sessionDisplay(s)
                            const unmarked = display.label === 'Not marked'
                            return (
                                <div key={s.id} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                                    <div style={{ minWidth: 0 }}>
                                        <div className="font-mono" style={{ display: 'flex', gap: 'var(--space-3)', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><CalendarDays size={12} /> {s.date}</span>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Clock size={12} /> {s.timeFrom}{s.timeTo ? ` - ${s.timeTo}` : ''}</span>
                                        </div>
                                        {s.notes && <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 4 }}>{s.notes}</p>}
                                        {s.checkIn && <p className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: 4 }}>In {s.checkIn}{s.checkOut ? ` · Out ${s.checkOut}` : ''}</p>}
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                                        {unmarked && (
                                            <>
                                                <button className="btn btn-secondary btn-sm" onClick={() => dispatch({ type: 'UPDATE_SESSION_ATTENDANCE', payload: { id: s.id, status: 'Completed' } })}>Attended</button>
                                                <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => dispatch({ type: 'UPDATE_SESSION_ATTENDANCE', payload: { id: s.id, status: 'No-show' } })}>No-show</button>
                                            </>
                                        )}
                                        <span className={`tag ${display.tag}`}>{display.label}</span>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}
            </Modal>

            <Modal isOpen={!!editingClient} onClose={closeEdit} title={`Body Composition — ${editingClient?.name}`}>
                <div className="ui-form">
                    <FormGrid cols={3}>
                        {fields.map(({ key, label, unit, placeholder }) => (
                            <FormField key={key} label={`${label}${unit ? ` (${unit})` : ''}`}>
                                <input
                                    className="input"
                                    type="number"
                                    name={key}
                                    value={form[key] ?? ''}
                                    onChange={handleChange}
                                    placeholder={placeholder}
                                    min="0"
                                    step="0.1"
                                />
                            </FormField>
                        ))}
                    </FormGrid>

                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={closeEdit}>Cancel</button>
                        <button className={`btn btn-sm ${saved ? 'btn-secondary' : 'btn-primary'}`} onClick={handleSave} style={{ minWidth: 140 }}>
                            <Save size={14} />
                            {saved ? '✓ Saved!' : 'Save Changes'}
                        </button>
                    </FormActions>
                </div>
            </Modal>

            {/* Assign Program Modal */}
            <Modal isOpen={!!programClient} onClose={closeProgramModal} title={`Assign Program — ${programClient?.name}`} className="modal-content--xl">
                <div className="ui-form">
                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                        Select a workout program to assign. Create programs in <strong>Workout Builder</strong>.
                    </p>

                    {state.programs.length === 0 ? (
                        <EmptyState
                            variant="dashed"
                            compact
                            description="No programs saved yet. Go to Workout Builder to create one."
                        />
                    ) : (
                        <div style={{ display: 'flex', gap: 'var(--space-4)', minHeight: 0 }}>
                            <div style={{ flex: expandedProgId ? '0 0 260px' : '1', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', maxHeight: 460, overflowY: 'auto', paddingRight: 4, transition: 'flex 0.2s ease' }}>
                                {state.programs.map(prog => {
                                    const isSelected = selectedProgId === prog.id
                                    const isExpanded = expandedProgId === prog.id
                                    const totalEx = prog.days.reduce((a, d) => a + d.exercises.length, 0)
                                    return (
                                        <div key={prog.id} style={{
                                            border: `2px solid ${isSelected ? 'var(--accent)' : isExpanded ? 'rgba(139,92,246,0.4)' : 'var(--border)'}`,
                                            borderRadius: 'var(--radius-lg)', overflow: 'hidden',
                                            background: isSelected ? 'color-mix(in srgb, var(--accent) 8%, var(--bg-card))' : 'var(--bg-card)',
                                            transition: 'all 0.18s ease', flexShrink: 0,
                                        }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', cursor: 'pointer' }}
                                                onClick={() => setSelectedProgId(isSelected ? null : prog.id)}>
                                                <div style={{ width: 18, height: 18, borderRadius: '50%', border: `2px solid ${isSelected ? 'var(--accent)' : 'var(--border)'}`, background: isSelected ? 'var(--accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.18s' }}>
                                                    {isSelected && <CheckCircle2 size={11} color="#fff" />}
                                                </div>
                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                    <p style={{ fontWeight: 700, fontSize: 'var(--text-xs)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{prog.name}</p>
                                                    <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>{prog.days.length}d/wk · {totalEx} ex</p>
                                                </div>
                                                <button className="btn btn-secondary btn-sm"
                                                    onClick={e => { e.stopPropagation(); setExpandedProgId(isExpanded ? null : prog.id) }}>
                                                    {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                                    Preview
                                                </button>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>

                            {expandedProgId && (() => {
                                const prev = state.programs.find(p => p.id === expandedProgId)
                                if (!prev) return null
                                return (
                                    <div style={{ flex: 1, minWidth: 0, maxHeight: 460, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', paddingRight: 2 }}>
                                        <div style={{ flexShrink: 0, padding: 'var(--space-2) var(--space-3)', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <div>
                                                <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{prev.name}</p>
                                                <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>
                                                    {prev.days.length} day{prev.days.length !== 1 ? 's' : ''}/week · {prev.days.reduce((a, d) => a + d.exercises.length, 0)} exercises
                                                </p>
                                            </div>
                                            <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 16, padding: 4, lineHeight: 1 }}
                                                onClick={() => setExpandedProgId(null)}>×</button>
                                        </div>

                                        {prev.days.map(day => (
                                            <div key={day.id} style={{ flexShrink: 0 }}>
                                                <p style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6, paddingLeft: 2 }}>
                                                    {day.day}{day.label ? ` · ${day.label}` : ''}
                                                </p>
                                                {day.exercises.map((ex, exIdx) => {
                                                    const hasWeight = ex.showWeight && !ex.isTimeBased
                                                    return (
                                                        <div key={`prev-${day.id}-${exIdx}`} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', marginBottom: 8, overflow: 'hidden' }}>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', background: 'var(--bg-card)', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
                                                                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', minWidth: 20 }}>#{exIdx + 1}</span>
                                                                <span style={{ fontWeight: 700, fontSize: 'var(--text-xs)', flex: 1 }}>{ex.name}</span>
                                                                <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 3, background: ex.isTimeBased ? '#064e3b' : ex.type === 'Compound' ? '#1e3a5f' : '#3b1d60', color: '#fff', fontWeight: 700 }}>
                                                                    {ex.isTimeBased ? 'Timed' : ex.type}
                                                                </span>
                                                                <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>{ex.muscle}</span>
                                                            </div>
                                                            <div style={{ padding: '6px 12px' }}>
                                                                <div style={{ display: 'grid', gridTemplateColumns: hasWeight ? '24px 1fr 1fr' : '24px 1fr', gap: 6, marginBottom: 4 }}>
                                                                    <span style={miniThStyle}>SET</span>
                                                                    <span style={{ ...miniThStyle, textAlign: 'center' }}>{ex.isTimeBased ? 'TIME' : 'REPS'}</span>
                                                                    {hasWeight && <span style={{ ...miniThStyle, textAlign: 'center' }}>WEIGHT</span>}
                                                                </div>
                                                                {ex.sets.map((set, si) => (
                                                                    <div key={`prev-s${si}`} style={{ display: 'grid', gridTemplateColumns: hasWeight ? '24px 1fr 1fr' : '24px 1fr', gap: 6, marginBottom: 4, alignItems: 'center' }}>
                                                                        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textAlign: 'center' }}>{si + 1}</span>
                                                                        <span style={{ textAlign: 'center', background: 'var(--bg-card)', borderRadius: 'var(--radius-sm)', padding: '4px 0', fontSize: 11, fontWeight: 600 }}>
                                                                            {ex.isTimeBased ? `${set.duration ?? 30}s` : (set.reps ?? 10)}
                                                                        </span>
                                                                        {hasWeight && (
                                                                            <span style={{ textAlign: 'center', background: 'var(--bg-card)', borderRadius: 'var(--radius-sm)', padding: '4px 0', fontSize: 11, fontWeight: 600 }}>
                                                                                {set.weight && set.weight !== '' ? `${set.weight}kg` : '—'}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        ))}
                                    </div>
                                )
                            })()}
                        </div>
                    )}

                    <FormActions style={{ flexShrink: 0 }}>
                        <button className="btn btn-secondary btn-sm" onClick={closeProgramModal}>Cancel</button>
                        <button
                            className={`btn btn-sm ${assignSaved ? 'btn-secondary' : 'btn-primary'}`}
                            onClick={handleAssignProgram}
                            disabled={!selectedProgId}
                            style={{ minWidth: 168, opacity: selectedProgId ? 1 : 0.5 }}
                        >
                            <Calendar size={14} />
                            {assignSaved ? '✓ Program Assigned!' : 'Assign to Client'}
                        </button>
                    </FormActions>
                </div>
            </Modal>
        </PageContainer>
    )
}

const miniThStyle = {
    fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase',
    fontWeight: 700, letterSpacing: '0.05em',
}
