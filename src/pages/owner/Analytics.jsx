import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import StatCard from '../../components/StatCard'
import { computeMemberStatus } from '../../utils/helpers'

const TooltipStyle = { backgroundColor: '#1A1A1A', border: '1px solid #2A2A2A', borderRadius: '8px', color: '#F5F5F5' }

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const HOURS = ['6a', '7a', '8a', '9a', '10a', '11a', '12p', '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p']

const TIMEFRAME_SCALE = {
    'This Week': 1,
    'Last Week': 0.9,
    'This Month': 1.15,
}

export default function Analytics() {
    const { state } = useApp()
    const [timeframe, setTimeframe] = useState('This Week')

    const activeMembers = state.members.filter(m => computeMemberStatus(m.expiryDate, m.status) === 'active').length
    const totalCheckIns = (state.clientAttendance || []).length
    const confirmedSessions = (state.sessions || []).filter(s => s.status === 'Confirmed').length

    const scale = TIMEFRAME_SCALE[timeframe] || 1

    // Deterministic heatmap derived from member count + clientAttendance + timeframe
    const heatmapData = useMemo(() => {
        const baseFactor = Math.max(1, Math.round(state.members.length / 4))
        return DAYS.map((day, dIdx) => {
            return HOURS.map((hour, hIdx) => {
                // Morning peak (6-9a) & evening peak (5-8p)
                const isMorningPeak = hIdx >= 0 && hIdx <= 3
                const isEveningPeak = hIdx >= 11 && hIdx <= 14
                let val = isEveningPeak ? 65 : isMorningPeak ? 52 : 22
                // Deterministic variation by day & hour
                val += ((dIdx * 7 + hIdx * 11) % 25) + baseFactor * 3
                if (dIdx >= 5) val = Math.round(val * 0.65) // Weekends lighter
                return Math.min(100, Math.round(val * scale))
            })
        })
    }, [state.members.length, scale])

    const avgDailyFootfall = useMemo(() => {
        const base = Math.max(activeMembers * 2, totalCheckIns * 12)
        return Math.round(base * scale)
    }, [activeMembers, totalCheckIns, scale])

    const getHeatColor = (value) => {
        if (value > 80) return '#EF4444'
        if (value > 50) return '#F59E0B'
        if (value > 20) return '#22C55E'
        return '#2A2A2A'
    }

    const trainerPerformance = useMemo(() => {
        return state.trainers.map(t => ({
            name: t.name.split(' ')[0],
            rating: t.rating,
            clients: t.clientCount,
            score: Math.round((t.rating / 5) * 100)
        })).sort((a, b) => b.score - a.score)
    }, [state.trainers])

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>GYM</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>ANALYTICS</span>
                    </h1>
                    <p className="od-sub">Usage trends and performance metrics · {timeframe}</p>
                </div>
                <div className="page-header-actions">
                    <select className="input input-sm" style={{ width: 150 }} value={timeframe} onChange={e => setTimeframe(e.target.value)}>
                        <option>This Week</option>
                        <option>Last Week</option>
                        <option>This Month</option>
                    </select>
                </div>
            </div>

            <div className="grid-stats">
                <StatCard
                    label="Est. Daily Footfall"
                    value={avgDailyFootfall}
                    trend={`${activeMembers} active members`}
                    trendDirection="up"
                    trendVariant="success"
                />
                <StatCard
                    label="Logged Check-ins"
                    value={totalCheckIns}
                    trend="Via QR & desk"
                    trendDirection="none"
                    trendVariant="warning"
                />
                <StatCard
                    label="Confirmed PT Sessions"
                    value={confirmedSessions}
                    trend={`${(state.sessions || []).length} total bookings`}
                    trendDirection="none"
                    trendVariant="info"
                />
            </div>

            <div className="grid-2">
                {/* Heatmap */}
                <div className="card-flat">
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>Peak Hour Usage ({timeframe})</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', paddingLeft: 40, gap: 4 }}>
                            {HOURS.map(h => <div key={h} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: 'var(--text-muted)' }}>{h}</div>)}
                        </div>
                        {DAYS.map((day, dIdx) => (
                            <div key={day} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <div style={{ width: 36, fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{day}</div>
                                {heatmapData[dIdx].map((val, hIdx) => (
                                    <div
                                        key={hIdx}
                                        style={{
                                            flex: 1,
                                            height: 24,
                                            background: getHeatColor(val),
                                            borderRadius: 4,
                                            opacity: 0.85
                                        }}
                                        title={`${day} ${HOURS[hIdx]}: ${val}% capacity`}
                                    />
                                ))}
                            </div>
                        ))}
                    </div>
                    <div style={{ display: 'flex', gap: 16, marginTop: 'var(--space-4)', fontSize: 12, color: 'var(--text-muted)', justifyContent: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div style={{ width: 12, height: 12, background: '#2A2A2A', borderRadius: 2 }} /> Low</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div style={{ width: 12, height: 12, background: '#22C55E', borderRadius: 2 }} /> Moderate</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div style={{ width: 12, height: 12, background: '#F59E0B', borderRadius: 2 }} /> Busy</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div style={{ width: 12, height: 12, background: '#EF4444', borderRadius: 2 }} /> Peak</div>
                    </div>
                </div>

                {/* Trainer Performance */}
                <div className="card-flat">
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>Trainer Performance Score</h3>
                    <div style={{ height: 300 }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={trainerPerformance} layout="vertical" margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
                                <XAxis type="number" domain={[0, 100]} hide />
                                <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: '#A3A3A3', fontSize: 12 }} width={70} />
                                <Tooltip contentStyle={TooltipStyle} cursor={{ fill: '#2A2A2A' }} />
                                <Bar dataKey="score" radius={[0, 4, 4, 0]} barSize={24}>
                                    {trainerPerformance.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.score > 90 ? '#8B5CF6' : entry.score > 80 ? '#F59E0B' : '#3B82F6'} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>
        </div>
    )
}
