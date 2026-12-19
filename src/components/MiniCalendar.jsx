import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { todayISO } from '../utils/helpers'

// Month calendar; pass rangeEnd to highlight selected..rangeEnd as a range. Past dates disabled by default.
// Opens on the selected date's month; clicking the month label switches to a year grid.
export default function MiniCalendar({ selected, rangeEnd, onChange, isDisabled = iso => iso < todayISO() }) {
    const start = selected ? new Date(`${selected}T00:00:00`) : new Date()
    const [view, setView] = useState({ year: start.getFullYear(), month: start.getMonth() })
    const [pickingYear, setPickingYear] = useState(false)

    const firstDay = new Date(view.year, view.month, 1).getDay()
    const daysCount = new Date(view.year, view.month + 1, 0).getDate()
    const blanks = (firstDay + 6) % 7

    const monthLabel = new Date(view.year, view.month).toLocaleString('default', { month: 'long', year: 'numeric' })
    const yearPageStart = Math.floor(view.year / 12) * 12

    function toISO(d) {
        return `${view.year}-${String(view.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    }
    const currentISO = todayISO()

    // In year mode the arrows page 12 years; otherwise they step one month
    function step(dir) {
        setView(v => {
            if (pickingYear) return { ...v, year: v.year + dir * 12 }
            const d = new Date(v.year, v.month + dir)
            return { year: d.getFullYear(), month: d.getMonth() }
        })
    }

    return (
        <div style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-lg)', padding: 'var(--space-4)', userSelect: 'none' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-3)' }}>
                <button type="button" onClick={() => step(-1)} style={navBtn} aria-label="Previous">
                    <ChevronLeft size={14} />
                </button>
                <button
                    type="button"
                    onClick={() => setPickingYear(p => !p)}
                    style={{ ...navBtn, fontWeight: 700, fontSize: 'var(--text-sm)', color: 'var(--text-primary)', fontFamily: 'inherit' }}
                >
                    {pickingYear ? `${yearPageStart} – ${yearPageStart + 11}` : monthLabel}
                </button>
                <button type="button" onClick={() => step(1)} style={navBtn} aria-label="Next">
                    <ChevronRight size={14} />
                </button>
            </div>
            {pickingYear ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                    {Array.from({ length: 12 }, (_, i) => yearPageStart + i).map(y => {
                        const isSel = y === view.year
                        return (
                            <button
                                key={y}
                                type="button"
                                onClick={() => { setView(v => ({ ...v, year: y })); setPickingYear(false) }}
                                style={{
                                    padding: '10px 0', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12,
                                    fontWeight: isSel ? 800 : 400,
                                    background: isSel ? 'var(--accent)' : 'transparent',
                                    color: isSel ? 'var(--text-inverse)' : 'var(--text-primary)',
                                }}
                            >
                                {y}
                            </button>
                        )
                    })}
                </div>
            ) : (
                <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
                        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => (
                            <div key={d} style={{ textAlign: 'center', fontSize: 9, fontWeight: 700, color: 'var(--text-muted)', padding: '4px 0' }}>{d}</div>
                        ))}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
                        {Array.from({ length: blanks }).map((_, i) => <div key={`b${i}`} />)}
                        {Array.from({ length: daysCount }, (_, i) => i + 1).map(d => {
                            const iso = toISO(d)
                            const isSel = iso === selected || (rangeEnd && iso === rangeEnd)
                            const inRange = rangeEnd && iso > selected && iso < rangeEnd
                            const isToday = iso === currentISO
                            const disabled = isDisabled(iso)
                            return (
                                <button
                                    key={d}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => onChange(iso)}
                                    style={{
                                        textAlign: 'center', fontSize: 12, fontWeight: isSel ? 800 : isToday ? 700 : 400,
                                        padding: '6px 0', borderRadius: 6, border: 'none', cursor: disabled ? 'default' : 'pointer',
                                        background: isSel ? 'var(--accent)' : inRange ? 'color-mix(in srgb, var(--accent) 25%, transparent)' : isToday ? 'var(--accent-glow)' : 'transparent',
                                        color: isSel ? '#fff' : disabled ? 'var(--text-muted)' : 'var(--text-primary)',
                                        opacity: disabled ? 0.35 : 1,
                                    }}
                                >
                                    {d}
                                </button>
                            )
                        })}
                    </div>
                </>
            )}
        </div>
    )
}

const navBtn = {
    background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)',
    padding: 4, borderRadius: 4, display: 'flex', alignItems: 'center',
}
