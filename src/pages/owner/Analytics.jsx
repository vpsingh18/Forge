import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, Select, FormActions } from '../../components/ui'
import StatCard from '../../components/StatCard'
import Modal from '../../components/Modal'
import MiniCalendar from '../../components/MiniCalendar'
import { timeToMinutes, todayISO, formatDate } from '../../utils/helpers'

const TooltipStyle = { backgroundColor: '#1A1A1A', border: '1px solid #2A2A2A', borderRadius: '8px', color: '#F5F5F5' }

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const HOURS = ['6a', '7a', '8a', '9a', '10a', '11a', '12p', '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p']

const toISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// [start, end] YYYY-MM-DD of a preset timeframe; This Week / This Month run up to today
function getTimeframeRange(timeframe, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const monday = new Date(today)
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
    if (timeframe === 'Last Week') {
        const start = new Date(monday); start.setDate(monday.getDate() - 7)
        const end = new Date(monday); end.setDate(monday.getDate() - 1)
        return [toISO(start), toISO(end)]
    }
    if (timeframe === 'This Month') return [toISO(new Date(today.getFullYear(), today.getMonth(), 1)), toISO(today)]
    return [toISO(monday), toISO(today)]
}

// Check-ins per weekday (Mon-first) x hour slot (6a-8p) within [start, end]
function computeCheckInHeatmap(attendance, start, end) {
    const grid = DAYS.map(() => HOURS.map(() => 0))
    attendance.forEach(r => {
        if (!r.date || r.date < start || r.date > end) return
        const minutes = timeToMinutes(r.time)
        if (minutes == null) return
        const hIdx = Math.floor(minutes / 60) - 6
        if (hIdx < 0 || hIdx >= HOURS.length) return
        const [y, m, d] = r.date.split('-').map(Number)
        grid[(new Date(y, m - 1, d).getDay() + 6) % 7][hIdx]++
    })
    return grid
}

// Average distinct members checked in per day over [start, end], Sundays excluded; empty days count as 0
function computeAvgDailyFootfall(attendance, start, end) {
    if (!start || !end) return 0
    const membersByDay = {}
    attendance.forEach(r => { (membersByDay[r.date] ||= new Set()).add(r.memberId) })
    let days = 0, total = 0
    const [y, m, day] = start.split('-').map(Number)
    for (const d = new Date(y, m - 1, day); toISO(d) <= end; d.setDate(d.getDate() + 1)) {
        if (d.getDay() === 0) continue
        days++
        total += membersByDay[toISO(d)]?.size || 0
    }
    return days ? Math.round((total / days) * 10) / 10 : 0
}

export default function Analytics() {
    const { state } = useApp()
    const [timeframe, setTimeframe] = useState('This Week')
    const today = todayISO()
    const [customFrom, setCustomFrom] = useState(today.slice(0, 8) + '01')
    const [customTo, setCustomTo] = useState(today)
    const isCustom = timeframe === 'Custom'
    const [rangeDraft, setRangeDraft] = useState(null) // { from, to } while the custom-range popup is open

    // 1st click sets the start, 2nd sets the end (earlier click becomes the start)
    function pickRangeDate(iso) {
        setRangeDraft(d => (!d.from || d.to) ? { from: iso, to: '' } : iso < d.from ? { from: iso, to: d.from } : { from: d.from, to: iso })
    }
    function applyCustomRange() {
        setCustomFrom(rangeDraft.from); setCustomTo(rangeDraft.to); setTimeframe('Custom'); setRangeDraft(null)
    }
    const [rangeStart, rangeEnd] = isCustom ? [customFrom, customTo] : getTimeframeRange(timeframe)
    const periodLabel = isCustom ? `${formatDate(customFrom)} – ${formatDate(customTo)}` : timeframe

    const totalCheckIns = (state.clientAttendance || []).length
    const confirmedSessions = (state.sessions || []).filter(s => s.status === 'Confirmed').length

    const heatmapData = useMemo(
        () => computeCheckInHeatmap(state.clientAttendance || [], rangeStart, rangeEnd),
        [state.clientAttendance, rangeStart, rangeEnd]
    )
    // Colour is relative to the busiest slot in the timeframe (100%)
    const heatmapMax = Math.max(1, ...heatmapData.flat())

    const avgDailyFootfall = useMemo(
        () => computeAvgDailyFootfall(state.clientAttendance || [], rangeStart, rangeEnd),
        [state.clientAttendance, rangeStart, rangeEnd]
    )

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
        <PageContainer>
            <PageHeader
                title="Gym"
                accentTitle="Analytics"
                subtitle={`Usage trends and performance metrics · ${periodLabel}`}
                actions={
                    <>
                        {isCustom && (
                            <button className="btn btn-secondary btn-sm" onClick={() => setRangeDraft({ from: customFrom, to: customTo })}>
                                {periodLabel}
                            </button>
                        )}
                        <Select size="sm" style={{ width: 150 }} value={timeframe} onChange={e => e.target.value === 'Custom' ? setRangeDraft({ from: customFrom, to: customTo }) : setTimeframe(e.target.value)}>
                            <option>This Week</option>
                            <option>Last Week</option>
                            <option>This Month</option>
                            <option>Custom</option>
                        </Select>
                    </>
                }
            />

            <StatGrid cols={3}>
                <StatCard
                    label="Avg. Daily Footfall"
                    value={avgDailyFootfall}
                    trend="Unique check-ins/day, excl. Sundays"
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
            </StatGrid>

            <div className="grid-2">
                <Card title={`Peak Hour Usage (${periodLabel})`}>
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
                                            background: getHeatColor(val ? (val / heatmapMax) * 100 : 0),
                                            borderRadius: 4,
                                            opacity: 0.85
                                        }}
                                        title={`${day} ${HOURS[hIdx]}: ${val} check-in${val === 1 ? '' : 's'}`}
                                    />
                                ))}
                            </div>
                        ))}
                    </div>
                    <div style={{ display: 'flex', gap: 'var(--space-4)', marginTop: 'var(--space-4)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', justifyContent: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div style={{ width: 12, height: 12, background: '#2A2A2A', borderRadius: 2 }} /> Low</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div style={{ width: 12, height: 12, background: '#22C55E', borderRadius: 2 }} /> Moderate</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div style={{ width: 12, height: 12, background: '#F59E0B', borderRadius: 2 }} /> Busy</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div style={{ width: 12, height: 12, background: '#EF4444', borderRadius: 2 }} /> Peak</div>
                    </div>
                </Card>

                <Card title="Trainer Performance Score">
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
                </Card>
            </div>

            {rangeDraft && (
                <Modal isOpen onClose={() => setRangeDraft(null)} title="Custom Date Range">
                    <div className="ui-form">
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Click a start date, then an end date</p>
                        <MiniCalendar selected={rangeDraft.from} rangeEnd={rangeDraft.to} onChange={pickRangeDate} isDisabled={iso => iso > today} />
                        {rangeDraft.from && (
                            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--accent)', textAlign: 'center' }}>
                                Selected: {formatDate(rangeDraft.from)} – {rangeDraft.to ? formatDate(rangeDraft.to) : '…'}
                            </div>
                        )}
                        <FormActions align="between" bordered={false}>
                            <button className="btn btn-secondary btn-sm" onClick={() => setRangeDraft(null)}>Cancel</button>
                            <button className="btn btn-primary btn-sm" disabled={!rangeDraft.to} onClick={applyCustomRange} style={{ opacity: rangeDraft.to ? 1 : 0.4 }}>
                                Apply
                            </button>
                        </FormActions>
                    </div>
                </Modal>
            )}
        </PageContainer>
    )
}
