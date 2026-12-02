import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import StatCard from '../../components/StatCard'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { TrendingDown, TrendingUp, Activity, Scale } from 'lucide-react'
import { formatDate, findCurrentMember } from '../../utils/helpers'

const METRICS = [
    { key: 'weight', label: 'Weight', unit: 'kg', color: '#F59E0B' },
    { key: 'bodyFat', label: 'Body Fat', unit: '%', color: '#EF4444' },
    { key: 'muscleMass', label: 'Muscle Mass', unit: 'kg', color: '#22C55E' },
    { key: 'bmi', label: 'BMI', unit: '', color: '#3B82F6' },
]

export default function MyProgress() {
    const { state } = useApp()
    const { user } = useAuth()
    const [activeMetric, setActiveMetric] = useState('weight')

    const memberData = findCurrentMember(state.members, user)
    const entry = state.progressLogs.find(p => p.memberId === memberData?.id)
    const photos = (state.progressPhotos?.[memberData?.id] || [])
    const logs = useMemo(() => {
        if (!entry?.logs) return []
        return [...entry.logs].sort((a, b) => new Date(a.date) - new Date(b.date))
    }, [entry])

    const latest = logs[logs.length - 1]
    const previous = logs.length > 1 ? logs[logs.length - 2] : null
    const first = logs[0]

    const selectedMeta = METRICS.find(m => m.key === activeMetric) || METRICS[0]

    const delta = (key) => {
        if (!latest || !previous || latest[key] == null || previous[key] == null) return null
        return Number((latest[key] - previous[key]).toFixed(1))
    }

    const weightDelta = delta('weight')
    const fatDelta = delta('bodyFat')
    const muscleDelta = delta('muscleMass')

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>MY</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>PROGRESS</span>
                    </h1>
                    <p className="od-sub">Body composition trends & measurements · Goal: {memberData?.goal || 'General Fitness'}</p>
                </div>
            </div>

            {logs.length === 0 ? (
                <div className="card-flat" style={{ textAlign: 'center', padding: 'var(--space-16)' }}>
                    <Scale size={40} color="var(--accent)" style={{ margin: '0 auto var(--space-4)' }} />
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-2)' }}>No Progress Logs Yet</h3>
                    <p style={{ color: 'var(--text-muted)', maxWidth: 420, margin: '0 auto' }}>
                        Your trainer will record your body composition check-ins here after your weigh-ins.
                    </p>
                </div>
            ) : (
                <>
                    <div className="grid-stats">
                        <StatCard
                            label="Current Weight"
                            value={`${latest.weight} kg`}
                            trend={weightDelta !== null ? `${weightDelta > 0 ? '+' : ''}${weightDelta} kg vs last` : 'Initial log'}
                            trendDirection={weightDelta > 0 ? 'up' : weightDelta < 0 ? 'down' : 'none'}
                            trendVariant="warning"
                            sub={first ? `Start: ${first.weight} kg` : undefined}
                        />
                        <StatCard
                            label="Body Fat"
                            value={`${latest.bodyFat}%`}
                            trend={fatDelta !== null ? `${fatDelta > 0 ? '+' : ''}${fatDelta}% vs last` : 'Initial log'}
                            trendDirection={fatDelta > 0 ? 'up' : fatDelta < 0 ? 'down' : 'none'}
                            trendVariant={fatDelta <= 0 ? 'success' : 'danger'}
                            sub={first ? `Start: ${first.bodyFat}%` : undefined}
                        />
                        <StatCard
                            label="Muscle Mass"
                            value={`${latest.muscleMass} kg`}
                            trend={muscleDelta !== null ? `${muscleDelta > 0 ? '+' : ''}${muscleDelta} kg vs last` : 'Initial log'}
                            trendDirection={muscleDelta > 0 ? 'up' : muscleDelta < 0 ? 'down' : 'none'}
                            trendVariant={muscleDelta >= 0 ? 'success' : 'warning'}
                            sub={`Metabolic Age: ${latest.age || '—'}`}
                        />
                    </div>

                    {/* Trend Chart */}
                    <div className="card-flat">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 'var(--space-5)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <Activity size={18} color="var(--accent)" />
                                <h3 style={{ fontWeight: 700 }}>{selectedMeta.label} Trend</h3>
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                {METRICS.map(m => (
                                    <button
                                        key={m.key}
                                        className={`btn btn-sm ${activeMetric === m.key ? 'btn-primary' : 'btn-secondary'}`}
                                        onClick={() => setActiveMetric(m.key)}
                                    >
                                        {m.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div style={{ height: 280 }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={logs}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                                    <XAxis dataKey="date" stroke="var(--text-muted)" fontSize={12} />
                                    <YAxis stroke="var(--text-muted)" fontSize={12} domain={['auto', 'auto']} />
                                    <Tooltip
                                        contentStyle={{ backgroundColor: '#1A1A1A', border: '1px solid #2A2A2A', borderRadius: 8, color: '#F5F5F5' }}
                                        formatter={(val) => [`${val}${selectedMeta.unit ? ` ${selectedMeta.unit}` : ''}`, selectedMeta.label]}
                                    />
                                    <Line
                                        type="monotone"
                                        dataKey={activeMetric}
                                        stroke={selectedMeta.color}
                                        strokeWidth={3}
                                        dot={{ r: 4, fill: selectedMeta.color }}
                                        activeDot={{ r: 6 }}
                                    />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* Measurement History */}
                    <div className="card-flat">
                        <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>Check-in History</h3>
                        <div style={{ overflowX: 'auto' }}>
                            <table className="rev-table" style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 12 }}>
                                        <th style={{ padding: '10px 0' }}>Date</th>
                                        <th>Weight</th>
                                        <th>BMI</th>
                                        <th>Body Fat</th>
                                        <th>Muscle Mass</th>
                                        <th>Body Water</th>
                                        <th>Visceral Fat</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {[...logs].reverse().map(log => (
                                        <tr key={log.id} style={{ borderBottom: '1px solid var(--border)', fontSize: 14 }}>
                                            <td style={{ padding: '12px 0', fontFamily: 'var(--font-mono)' }}>{formatDate(log.date)}</td>
                                            <td className="font-mono" style={{ fontWeight: 700 }}>{log.weight} kg</td>
                                            <td className="font-mono">{log.bmi}</td>
                                            <td className="font-mono">{log.bodyFat}%</td>
                                            <td className="font-mono" style={{ color: 'var(--success)' }}>{log.muscleMass} kg</td>
                                            <td className="font-mono">{log.bodyWater}%</td>
                                            <td className="font-mono">{log.visceralFat}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {photos.length > 0 && (
                <div className="card-flat">
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>Progress Photos ({photos.length})</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 'var(--space-4)' }}>
                        {photos.map((photo, idx) => (
                            <div key={photo.id || idx} style={{ position: 'relative', aspectRatio: '3/4', borderRadius: 'var(--radius-lg)', overflow: 'hidden', border: '1px solid var(--border)' }}>
                                <img src={photo.url} alt={`Progress ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                {photo.date && (
                                    <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '6px 10px', background: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent)', fontSize: 10, color: '#fff', fontWeight: 600 }}>
                                        {formatDate(photo.date)}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    )
}
