import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable, EmptyState } from '../../components/ui'
import StatCard from '../../components/StatCard'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { Activity, Scale } from 'lucide-react'
import { formatDate, findCurrentMember } from '../../utils/helpers'
import { usePhotoImages } from '../../hooks/usePhotoImages'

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
    const { images, failed: photosFailed, retry: retryPhotos } = usePhotoImages(photos)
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

    const historyColumns = [
        { key: 'date', label: 'Date', render: log => <span className="font-mono">{formatDate(log.date)}</span> },
        { key: 'weight', label: 'Weight', align: 'right', render: log => <span className="font-mono" style={{ fontWeight: 700 }}>{log.weight} kg</span> },
        { key: 'bmi', label: 'BMI', align: 'right', render: log => <span className="font-mono">{log.bmi}</span> },
        { key: 'bodyFat', label: 'Body Fat', align: 'right', render: log => <span className="font-mono">{log.bodyFat}%</span> },
        { key: 'muscleMass', label: 'Muscle Mass', align: 'right', render: log => <span className="font-mono" style={{ color: 'var(--success)' }}>{log.muscleMass} kg</span> },
        { key: 'bodyWater', label: 'Body Water', align: 'right', render: log => <span className="font-mono">{log.bodyWater}%</span> },
        { key: 'visceralFat', label: 'Visceral Fat', align: 'right', render: log => <span className="font-mono">{log.visceralFat}</span> },
    ]

    return (
        <PageContainer>
            <PageHeader
                title="My"
                accentTitle="Progress"
                subtitle={`Body composition trends & measurements · Goal: ${memberData?.goal || 'General Fitness'}`}
            />

            {logs.length === 0 ? (
                <EmptyState
                    icon={<Scale size={40} color="var(--accent)" />}
                    title="No Progress Logs Yet"
                    description="Your trainer will record your body composition check-ins here after your weigh-ins."
                />
            ) : (
                <>
                    <StatGrid cols={3}>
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
                    </StatGrid>

                    <Card
                        title={
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                                <Activity size={18} color="var(--accent)" /> {selectedMeta.label} Trend
                            </span>
                        }
                        headerActions={
                            <div className="tab-row" style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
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
                        }
                    >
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
                    </Card>

                    <Card title="Check-in History">
                        <DataTable columns={historyColumns} data={[...logs].reverse()} />
                    </Card>
                </>
            )}

            {photos.length > 0 && (
                <Card title={`Progress Photos (${photos.length})`}>
                    {photosFailed && (
                        <p role="alert" style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginBottom: 'var(--space-3)' }}>
                            Some photos couldn’t be loaded. <button className="btn btn-secondary btn-sm" onClick={retryPhotos}>Try again</button>
                        </p>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 'var(--space-4)' }}>
                        {photos.map((photo, idx) => (
                            <div key={photo.id || idx} style={{ position: 'relative', aspectRatio: '3/4', borderRadius: 'var(--radius-lg)', overflow: 'hidden', border: '1px solid var(--border)' }}>
                                <img src={images[photo.id]} alt={`Progress ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                {photo.date && (
                                    <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '6px 10px', background: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent)', fontSize: 10, color: '#fff', fontWeight: 600 }}>
                                        {formatDate(photo.date)}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </Card>
            )}
        </PageContainer>
    )
}
