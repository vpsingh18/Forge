import { useState } from 'react'
import { TrendingUp, TrendingDown, Minus, ClipboardList, History, Save } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { generateUuid, findCurrentTrainer, getStatusTag, computeMemberStatus, todayISO } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, Avatar, EmptyState, DataTable, FormField, FormGrid, FormActions } from '../../components/ui'
import Modal from '../../components/Modal'
import { analyzeTrends, mapGoalToEnum } from '../../utils/trendEngine'

const PREVIEW_METRICS = [
    { key: 'weight', label: 'Weight', unit: 'kg' },
    { key: 'bmi', label: 'BMI', unit: '' },
    { key: 'bodyFat', label: 'Body Fat', unit: '%' },
    { key: 'muscleMass', label: 'Muscle', unit: 'kg' },
]

const ALL_METRICS = [
    // max: largest value the progress_logs column (or a percentage) can hold; int: integer column
    { key: 'weight', label: 'Weight', unit: 'kg', placeholder: '75.0', max: 999.99 },
    { key: 'bmi', label: 'BMI', unit: '', placeholder: '23.5', max: 999.9 },
    { key: 'bodyFat', label: 'Body Fat', unit: '%', placeholder: '18.5', max: 100 },
    { key: 'muscleMass', label: 'Muscle Mass', unit: 'kg', placeholder: '35.0', max: 999.99 },
    { key: 'fatFreeWeight', label: 'Fat-Free Wt', unit: 'kg', placeholder: '61.5', max: 999.99 },
    { key: 'visceralFat', label: 'Visceral Fat', unit: '', placeholder: '7', max: 99, int: true },
    { key: 'boneMass', label: 'Bone Mass', unit: 'kg', placeholder: '3.2', max: 99.99 },
    { key: 'bodyWater', label: 'Body Water', unit: '%', placeholder: '55.0', max: 100 },
]

const GOAL_META = {
    'Muscle Gain': { color: '#60a5fa', bg: '#1e3a5f' },
    'Weight Loss': { color: '#34d399', bg: '#064e3b' },
    'Strength': { color: '#c084fc', bg: '#3b1d60' },
    'General Fitness': { color: '#a78bfa', bg: '#1c1c2e' },
    'Flexibility': { color: '#4ade80', bg: '#1a2e1a' },
}

const SC = { POSITIVE: '#22c55e', NEGATIVE: '#ef4444', NEUTRAL: 'var(--text-muted)' }

function validateLog(form, today) {
    const errors = {}
    if (!form.date) errors.date = 'Date is required.'
    else if (form.date > today) errors.date = 'Date cannot be in the future.'
    let filled = 0
    for (const { key, max, int } of ALL_METRICS) {
        const raw = form[key]
        if (raw === '' || raw == null) continue
        filled++
        const n = Number(raw)
        if (!Number.isFinite(n) || n <= 0) errors[key] = 'Enter a number above 0.'
        else if (n > max) errors[key] = `Must be ${max} or less.`
        else if (int && !Number.isInteger(n)) errors[key] = 'Enter a whole number.'
    }
    if (!filled) errors.form = 'Enter at least one measurement.'
    return errors
}
function fmtVal(v, u) { return v != null ? (u ? `${v}${u}` : `${v}`) : '—' }
function fmtDelta(d, u) { return d > 0 ? (u ? `${Number(d).toFixed(1)}${u}` : Number(d).toFixed(1)) : null }

function TrendRow({ mt, unit }) {
    if (!mt) return <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>baseline</div>
    const color = SC[mt.sentiment]
    if (mt.direction === 'STABLE') return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2, fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>
            <Minus size={10} /> stable
        </div>
    )
    const Icon = mt.direction === 'UP' ? TrendingUp : TrendingDown
    return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
            <Icon size={10} color={color} />
            <span style={{ fontSize: 10, fontWeight: 700, color }}>{fmtDelta(mt.delta, unit)}</span>
        </div>
    )
}

export default function ProgressTracker() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const trainerData = findCurrentTrainer(state.trainers, user)
    // PT clients first; sort is stable so existing order holds within each group
    const clients = state.members.filter(m => m.trainerId === trainerData?.id)
        .sort((a, b) => (b.membershipType === 'pt') - (a.membershipType === 'pt'))

    const [logClient, setLogClient] = useState(null)
    const [historyClient, setHistoryClient] = useState(null)
    const [logForm, setLogForm] = useState({})
    const [logSaved, setLogSaved] = useState(false)
    const [logErrors, setLogErrors] = useState({})

    function getClientLogs(id) {
        return state.progressLogs.find(e => e.memberId === id)?.logs ?? []
    }

    function openLog(client) {
        setLogForm({
            date: todayISO(),
            weight: '',
            bmi: '',
            bodyFat: '',
            muscleMass: '',
            fatFreeWeight: '',
            visceralFat: '',
            boneMass: '',
            bodyWater: '',
        })
        setLogSaved(false)
        setLogErrors({})
        setLogClient(client)
    }

    function closeLog() { setLogClient(null); setLogForm({}); setLogSaved(false); setLogErrors({}) }

    function handleLogSave() {
        if (logSaved) return
        const errors = validateLog(logForm, todayISO())
        setLogErrors(errors)
        if (Object.keys(errors).length) return
        const num = k => logForm[k] !== '' && logForm[k] != null ? parseFloat(logForm[k]) : null
        dispatch({
            type: 'ADD_PROGRESS_LOG',
            payload: {
                memberId: logClient.id,
                log: {
                    id: generateUuid(), date: logForm.date,
                    weight: num('weight'), bmi: num('bmi'), bodyFat: num('bodyFat'),
                    fatFreeWeight: num('fatFreeWeight'), visceralFat: num('visceralFat'),
                    muscleMass: num('muscleMass'), boneMass: num('boneMass'),
                    bodyWater: num('bodyWater'), age: logClient.age ?? null,
                }
            }
        })
        setLogSaved(true)
        setTimeout(closeLog, 800)
    }

    return (
        <PageContainer>
            <PageHeader
                title="Progress"
                accentTitle="Tracker"
                subtitle={`Body composition check-ins · ${clients.length} client${clients.length !== 1 ? 's' : ''}`}
            />

            {clients.length === 0 ? (
                <EmptyState title="No clients assigned to you." />
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 'var(--space-5)', alignItems: 'stretch' }}>
                    {clients.map(client => {
                        const logs = getClientLogs(client.id)
                        const latest = logs[logs.length - 1] ?? null
                        const prev = logs[logs.length - 2] ?? null
                        const goalKey = mapGoalToEnum(client.goal)
                        const trend = analyzeTrends(latest, prev, goalKey)
                        const meta = GOAL_META[client.goal] ?? GOAL_META['General Fitness']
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
                                            <span style={{ display: 'inline-block', marginTop: 4, fontSize: 10, fontWeight: 700, padding: '2px 9px', borderRadius: 999, background: meta.bg, color: meta.color }}>
                                                {client.goal}
                                            </span>
                                            {' '}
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
                                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                        <span className={`tag ${getStatusTag(effectiveStatus)}`}>{effectiveStatus}</span>
                                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 5 }}>
                                            {logs.length === 0 ? 'No check-ins' : `${logs.length} check-in${logs.length !== 1 ? 's' : ''}`}
                                        </div>
                                        {latest && <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 1 }}>Last: {latest.date}</div>}
                                    </div>
                                </div>

                                {latest ? (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 'var(--space-2)', paddingTop: 'var(--space-3)', borderTop: '1px solid var(--border)', alignItems: 'stretch' }}>
                                        {PREVIEW_METRICS.map(({ key, label, unit }) => {
                                            const val = latest[key]
                                            const mt = trend.status === 'TREND' ? trend.metrics?.[key] : null
                                            return (
                                                <div key={key} style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: '12px 6px 10px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                                    <div style={{ height: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                        <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
                                                            {label}
                                                        </span>
                                                    </div>
                                                    <div style={{ height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
                                                        <span className="font-mono" style={{ fontSize: 16, fontWeight: 800, lineHeight: 1, whiteSpace: 'nowrap' }}>
                                                            {fmtVal(val, unit)}
                                                        </span>
                                                    </div>
                                                    <div style={{ height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
                                                        <TrendRow mt={mt} unit={unit} />
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>
                                ) : (
                                    <EmptyState variant="dashed" compact description="No metrics logged yet." />
                                )}

                                <FormActions style={{ marginTop: 'auto', paddingTop: 'var(--space-3)' }}>
                                    {logs.length > 0 && (
                                        <button className="btn btn-secondary btn-sm" onClick={() => setHistoryClient(client)}>
                                            <History size={13} /> History ({logs.length})
                                        </button>
                                    )}
                                    <button className="btn btn-primary btn-sm" onClick={() => openLog(client)}>
                                        <ClipboardList size={13} /> Log Progress
                                    </button>
                                </FormActions>
                            </Card>
                        )
                    })}
                </div>
            )}

            {/* Log Progress Modal */}
            <Modal isOpen={!!logClient} onClose={closeLog} title={`Log Progress — ${logClient?.name}`}>
                <div className="ui-form">
                    <FormField
                        label="Date"
                        error={logErrors.date}
                        hint={logClient && getClientLogs(logClient.id).some(l => l.date === logForm.date) ? 'A check-in already exists for this date. Saving will replace it.' : undefined}
                    >
                        <input
                            className="input"
                            type="date"
                            max={todayISO()}
                            value={logForm.date ?? ''}
                            onChange={e => setLogForm(p => ({ ...p, date: e.target.value }))}
                        />
                    </FormField>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                        <span className="ui-form-label">Body Metrics</span>
                        <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                    </div>

                    <FormGrid cols={2}>
                        {ALL_METRICS.map(({ key, label, unit, placeholder, max, int }) => (
                            <FormField key={key} label={`${label}${unit ? ` (${unit})` : ''}`} error={logErrors[key]}>
                                <input
                                    className="input"
                                    type="number"
                                    min="0"
                                    max={max}
                                    step={int ? '1' : '0.1'}
                                    placeholder={placeholder}
                                    value={logForm[key] ?? ''}
                                    onChange={e => setLogForm(p => ({ ...p, [key]: e.target.value }))}
                                />
                            </FormField>
                        ))}
                    </FormGrid>

                    {logErrors.form && <span className="ui-form-error">{logErrors.form}</span>}

                    <FormActions>
                        <button className="btn btn-secondary btn-sm" onClick={closeLog}>Cancel</button>
                        <button
                            className={`btn btn-sm ${logSaved ? 'btn-secondary' : 'btn-primary'}`}
                            onClick={handleLogSave}
                            disabled={logSaved}
                            style={{ minWidth: 148 }}
                        >
                            <Save size={13} />
                            {logSaved ? '✓ Saved!' : 'Save Progress'}
                        </button>
                    </FormActions>
                </div>
            </Modal>

            {/* History Modal */}
            <Modal
                isOpen={!!historyClient}
                onClose={() => setHistoryClient(null)}
                title={`Progress History — ${historyClient?.name}`}
                className="modal-content--xl"
            >
                {historyClient && (() => {
                    const logs = getClientLogs(historyClient.id)
                    const goalKey = mapGoalToEnum(historyClient.goal)
                    const meta = GOAL_META[historyClient.goal] ?? GOAL_META['General Fitness']
                    const reversedLogs = [...logs].reverse()
                    const tableRows = reversedLogs.map((entry, rIdx) => {
                        const prevEntry = reversedLogs[rIdx + 1] ?? null
                        return {
                            ...entry,
                            isBaseline: !prevEntry,
                            isLatest: rIdx === 0,
                            trend: analyzeTrends(entry, prevEntry, goalKey),
                        }
                    })

                    const columns = [
                        {
                            key: 'date',
                            label: 'Date',
                            cellStyle: { whiteSpace: 'nowrap', verticalAlign: 'top' },
                            render: row => (
                                <>
                                    <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>{row.date}</div>
                                    {row.isBaseline && <span className="tag tag-info" style={{ fontSize: 9, marginTop: 3 }}>Baseline</span>}
                                    {row.isLatest && !row.isBaseline && <span className="tag tag-success" style={{ fontSize: 9, marginTop: 3 }}>Latest</span>}
                                </>
                            ),
                        },
                        ...ALL_METRICS.map(({ key, label, unit }) => ({
                            key,
                            label,
                            cellStyle: { verticalAlign: 'top' },
                            render: row => {
                                const m = row.trend.status === 'TREND' ? row.trend.metrics?.[key] : null
                                const color = m ? SC[m.sentiment] : null
                                return (
                                    <>
                                        <div style={{ fontWeight: 600, fontSize: 'var(--text-xs)' }}>{fmtVal(row[key], unit)}</div>
                                        {m && m.delta > 0 ? (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: 2 }}>
                                                {m.direction === 'UP' ? <TrendingUp size={9} color={color} /> : m.direction === 'DOWN' ? <TrendingDown size={9} color={color} /> : <Minus size={9} color="var(--text-muted)" />}
                                                <span style={{ fontSize: 9, fontWeight: 700, color }}>{fmtDelta(m.delta, unit)}</span>
                                            </div>
                                        ) : (
                                            <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 2 }}>{row.isBaseline ? 'baseline' : '—'}</div>
                                        )}
                                    </>
                                )
                            },
                        })),
                    ]

                    return (
                        <div className="ui-form">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 10px', borderRadius: 999, background: meta.bg, color: meta.color }}>{historyClient.goal}</span>
                                <span><span style={{ color: '#22c55e' }}>●</span> Positive</span>
                                <span><span style={{ color: '#ef4444' }}>●</span> Negative</span>
                                <span style={{ color: 'var(--text-muted)' }}><span>●</span> Neutral</span>
                            </div>
                            <DataTable
                                columns={columns}
                                data={tableRows}
                                stickyHeader
                                maxHeight={440}
                                rowStyle={row => ({
                                    background: row.isLatest ? 'color-mix(in srgb, var(--accent) 5%, transparent)' : 'transparent',
                                })}
                            />
                        </div>
                    )
                })()}
            </Modal>
        </PageContainer>
    )
}
