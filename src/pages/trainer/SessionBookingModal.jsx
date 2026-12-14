import { useState, useMemo, useRef } from 'react'
import { ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react'
import Modal from '../../components/Modal'
import { Avatar, FormField, FormGrid, FormActions, Select } from '../../components/ui'
import { findSessionClashes, todayISO } from '../../utils/helpers'

// shortcut: fixed gym hours (5 AM–10 PM); read them from gym Settings once open/close times are added there
const GYM_OPEN_HOUR = 5
const GYM_CLOSE_HOUR = 22

function generateTimeSlots() {
    const slots = []
    for (let h = GYM_OPEN_HOUR; h <= GYM_CLOSE_HOUR; h++) {
        slots.push(`${String(h).padStart(2, '0')}:00`)
        if (h < GYM_CLOSE_HOUR) slots.push(`${String(h).padStart(2, '0')}:30`)
    }
    return slots
}
// Ends run up to closing time; starts stop half an hour before it
const TIME_SLOTS = generateTimeSlots()
const START_SLOTS = TIME_SLOTS.slice(0, -1)

// True if `time` ("HH:MM") on `date` is already in the past; read fresh each call so an open form can't go stale
function startHasPassed(date, time) {
    if (!date || !time) return false
    if (date !== todayISO()) return date < todayISO()
    const d = new Date()
    return time < `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// Hour (1-12) + minute (0-59, blank = 00) + AM/PM -> "HH:MM" (24h); null if incomplete or out of range
function to24(hour, minute, ampm) {
    const h = Number(hour), m = Number(minute || 0)
    if (!hour || !ampm || h < 1 || h > 12 || m > 59) return null
    return `${String((h % 12) + (ampm === 'PM' ? 12 : 0)).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// Typed hour and minute with an AM/PM dropdown; reports "HH:MM" (24h) when complete, '' otherwise
function TimeInput12({ value, onChange }) {
    const [vh, vm] = value ? value.split(':').map(Number) : []
    const [hour, setHour] = useState(value ? String(vh % 12 || 12).padStart(2, '0') : '')
    const [minute, setMinute] = useState(value ? String(vm).padStart(2, '0') : '')
    const [ampm, setAmpm] = useState(value ? (vh >= 12 ? 'PM' : 'AM') : '')
    const digits = v => v.replace(/\D/g, '').slice(0, 2)
    const minuteRef = useRef(null)
    // Hour is complete at 2 digits, or at one digit 2-9 (no valid hour starts with those)
    function typeHour(v) {
        let h = digits(v)
        if (/^[2-9]$/.test(h)) h = '0' + h
        update(h, minute, ampm)
        if (h.length === 2) minuteRef.current?.select()
    }
    // Show both parts as two digits once the trainer leaves a box ("2" -> "02"); reads the box itself because state may not have updated yet when focus jumps
    const pad = v => (v.length === 1 ? '0' + v : v)
    function update(h, m, ap) {
        setHour(h); setMinute(m); setAmpm(ap)
        onChange(to24(h, m, ap) || '')
    }
    const badHour = hour !== '' && (Number(hour) < 1 || Number(hour) > 12)
    const badMinute = minute !== '' && Number(minute) > 59
    return (
        <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input className="input font-mono" inputMode="numeric" placeholder="hh" aria-label="Hour" onFocus={e => e.target.select()} style={{ width: 56, textAlign: 'center' }}
                    value={hour} onChange={e => typeHour(e.target.value)} onBlur={e => update(pad(digits(e.target.value)), minute, ampm)} />
                <span style={{ fontWeight: 700 }}>:</span>
                <input ref={minuteRef} className="input font-mono" inputMode="numeric" placeholder="mm" aria-label="Minute" onFocus={e => e.target.select()} style={{ width: 56, textAlign: 'center' }}
                    value={minute} onChange={e => update(hour, digits(e.target.value), ampm)} onBlur={e => update(hour, pad(digits(e.target.value)), ampm)} />
                <div style={{ flex: 1, minWidth: 84 }}>
                    <Select placeholder="AM/PM" value={ampm} onChange={e => update(hour, minute, e.target.value)}>
                        <option value="AM">AM</option>
                        <option value="PM">PM</option>
                    </Select>
                </div>
            </div>
            {(badHour || badMinute) && <span className="ui-form-error">Hour must be 1–12 and minutes 0–59.</span>}
        </>
    )
}

function fmt12(t) {
    if (!t) return ''
    const [h, m] = t.split(':').map(Number)
    const ampm = h >= 12 ? 'PM' : 'AM'
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ampm}`
}

const GOAL_META = {
    'Muscle Gain': { color: '#60a5fa', bg: '#1e3a5f' },
    'Weight Loss': { color: '#34d399', bg: '#064e3b' },
    'Strength': { color: '#c084fc', bg: '#3b1d60' },
    'General Fitness': { color: '#a78bfa', bg: '#1c1c2e' },
    'Flexibility': { color: '#4ade80', bg: '#1a2e1a' },
}

function MiniCalendar({ selected, onChange }) {
    const today = new Date()
    const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() })

    const firstDay = new Date(view.year, view.month, 1).getDay()
    const daysCount = new Date(view.year, view.month + 1, 0).getDate()
    const blanks = (firstDay + 6) % 7

    const monthLabel = new Date(view.year, view.month).toLocaleString('default', { month: 'long', year: 'numeric' })

    function toISO(d) {
        return `${view.year}-${String(view.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    }
    const todayISO = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

    return (
        <div style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-lg)', padding: 'var(--space-4)', userSelect: 'none' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-3)' }}>
                <button
                    onClick={() => setView(v => {
                        const d = new Date(v.year, v.month - 1)
                        return { year: d.getFullYear(), month: d.getMonth() }
                    })}
                    style={navBtn}
                >
                    <ChevronLeft size={14} />
                </button>
                <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{monthLabel}</span>
                <button
                    onClick={() => setView(v => {
                        const d = new Date(v.year, v.month + 1)
                        return { year: d.getFullYear(), month: d.getMonth() }
                    })}
                    style={navBtn}
                >
                    <ChevronRight size={14} />
                </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => (
                    <div key={d} style={{ textAlign: 'center', fontSize: 9, fontWeight: 700, color: 'var(--text-muted)', padding: '4px 0' }}>{d}</div>
                ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
                {Array.from({ length: blanks }).map((_, i) => <div key={`b${i}`} />)}
                {Array.from({ length: daysCount }, (_, i) => i + 1).map(d => {
                    const iso = toISO(d)
                    const isSel = iso === selected
                    const isToday = iso === todayISO
                    const isPast = iso < todayISO
                    return (
                        <button
                            key={d}
                            disabled={isPast}
                            onClick={() => onChange(iso)}
                            style={{
                                textAlign: 'center', fontSize: 12, fontWeight: isSel ? 800 : isToday ? 700 : 400,
                                padding: '6px 0', borderRadius: 6, border: 'none', cursor: isPast ? 'default' : 'pointer',
                                background: isSel ? 'var(--accent)' : isToday ? 'rgba(139,92,246,0.2)' : 'transparent',
                                color: isSel ? '#fff' : isPast ? 'var(--text-muted)' : 'var(--text-primary)',
                                opacity: isPast ? 0.35 : 1,
                            }}
                        >
                            {d}
                        </button>
                    )
                })}
            </div>
        </div>
    )
}

export default function SessionBookingModal({ isOpen, onClose, ptClients, onConfirm, sessions = [], trainerId }) {
    const [step, setStep] = useState(1)
    const [clientId, setClientId] = useState(null)
    const [date, setDate] = useState('')
    const [timeFrom, setTimeFrom] = useState('')
    const [timeTo, setTimeTo] = useState('')
    const [notes, setNotes] = useState('')
    const [done, setDone] = useState(false)
    const [customTime, setCustomTime] = useState(false)
    // "HH:MM" strings compare correctly as text
    const endBeforeStart = !!(timeFrom && timeTo && timeTo <= timeFrom)
    const startPassed = !!timeFrom && startHasPassed(date, timeFrom)
    const fromSlots = START_SLOTS.filter(t => !startHasPassed(date, t))

    const selectedClient = ptClients.find(c => c.id === clientId)
    const toSlots = useMemo(() => TIME_SLOTS.filter(t => t > timeFrom), [timeFrom])
    const [clashError, setClashError] = useState('')
    const clashesFor = (from, to) => findSessionClashes(sessions, { trainerId, date, timeFrom: from, timeTo: to })
    // A start time is taken if a session is running during its first half hour
    const nextSlot = t => TIME_SLOTS[TIME_SLOTS.indexOf(t) + 1]

    function reset() {
        setStep(1); setClientId(null); setDate(''); setTimeFrom(''); setTimeTo(''); setNotes(''); setDone(false); setClashError(''); setCustomTime(false)
    }

    function handleClose() { reset(); onClose() }

    function handleConfirm() {
        if (done || endBeforeStart) return
        if (startHasPassed(date, timeFrom)) { setClashError('Start time has already passed.'); return }
        const clash = clashesFor(timeFrom, timeTo)[0]
        if (clash) {
            setClashError(`Clashes with ${clash.clientName || 'another session'} (${clash.timeFrom}–${clash.timeTo || '?'}, ${clash.status}).`)
            return
        }
        onConfirm({ clientId, clientName: selectedClient.name, date, timeFrom, timeTo, notes })
        setDone(true)
        setTimeout(() => { reset(); onClose() }, 900)
    }

    const STEP_LABELS = ['Select Client', 'Pick Date', 'Time Slot']

    return (
        <Modal isOpen={isOpen} onClose={handleClose} title="Book a Session">
            <div className="ui-form">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {STEP_LABELS.map((l, i) => {
                        const s = i + 1
                        const active = step === s
                        const isDone = step > s
                        return (
                            <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, flex: s < 3 ? 1 : 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                    <div style={{
                                        width: 22, height: 22, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        fontSize: 10, fontWeight: 800, background: isDone ? '#22c55e' : active ? 'var(--accent)' : 'var(--bg-input)',
                                        color: isDone || active ? '#fff' : 'var(--text-muted)', flexShrink: 0,
                                    }}>{isDone ? '✓' : s}</div>
                                    <span style={{ fontSize: 10, fontWeight: active ? 700 : 400, color: active ? 'var(--text-primary)' : 'var(--text-muted)', whiteSpace: 'nowrap' }}>{l}</span>
                                </div>
                                {s < 3 && <div style={{ flex: 1, height: 1, background: isDone ? '#22c55e' : 'var(--border)' }} />}
                            </div>
                        )
                    })}
                </div>

                {step === 1 && (
                    <div className="ui-form">
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>Select a PT client for this session</p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', maxHeight: 300, overflowY: 'auto' }}>
                            {ptClients.length === 0 && (
                                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', textAlign: 'center', padding: 'var(--space-6) 0' }}>No PT clients assigned yet.</p>
                            )}
                            {ptClients.map(c => {
                                const isSelected = clientId === c.id
                                const meta = GOAL_META[c.goal] ?? GOAL_META['General Fitness']
                                return (
                                    <div
                                        key={c.id}
                                        onClick={() => setClientId(c.id)}
                                        style={{
                                            border: `2px solid ${isSelected ? 'var(--accent)' : 'var(--border)'}`,
                                            borderRadius: 'var(--radius-lg)', padding: 'var(--space-3) var(--space-4)', cursor: 'pointer',
                                            background: isSelected ? 'color-mix(in srgb, var(--accent) 8%, var(--bg-card))' : 'var(--bg-card)',
                                            display: 'flex', alignItems: 'center', gap: 'var(--space-3)', transition: 'all 0.15s',
                                        }}
                                    >
                                        <Avatar name={c.name} size="sm" />
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <p style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>{c.name}</p>
                                            <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: meta.bg, color: meta.color }}>{c.goal}</span>
                                        </div>
                                        {isSelected && <CheckCircle2 size={18} color="var(--accent)" style={{ flexShrink: 0 }} />}
                                    </div>
                                )
                            })}
                        </div>
                        <FormActions bordered={false}>
                            <button className="btn btn-primary btn-sm" disabled={!clientId} onClick={() => setStep(2)} style={{ opacity: clientId ? 1 : 0.4 }}>
                                Next →
                            </button>
                        </FormActions>
                    </div>
                )}

                {step === 2 && (
                    <div className="ui-form">
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                            Booking session for <strong>{selectedClient?.name}</strong>
                        </p>
                        <MiniCalendar selected={date} onChange={setDate} />
                        {date && (
                            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--accent)', textAlign: 'center' }}>
                                Selected: {new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
                            </div>
                        )}
                        <FormActions align="between" bordered={false}>
                            <button className="btn btn-secondary btn-sm" onClick={() => setStep(1)}>← Back</button>
                            <button className="btn btn-primary btn-sm" disabled={!date} onClick={() => setStep(3)} style={{ opacity: date ? 1 : 0.4 }}>
                                Next →
                            </button>
                        </FormActions>
                    </div>
                )}

                {step === 3 && (
                    <div className="ui-form">
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                            <strong>{selectedClient?.name}</strong> · {new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                        </p>

                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ alignSelf: 'flex-start' }}
                            onClick={() => { setCustomTime(c => !c); setTimeFrom(''); setTimeTo(''); setClashError('') }}
                        >
                            {customTime ? 'Use time list' : 'Custom time'}
                        </button>

                        {customTime ? (
                            <FormGrid cols={2}>
                                <FormField label="From">
                                    <TimeInput12 value={timeFrom} onChange={v => { setTimeFrom(v); setClashError('') }} />
                                </FormField>
                                <FormField label="To">
                                    <TimeInput12 value={timeTo} onChange={v => { setTimeTo(v); setClashError('') }} />
                                </FormField>
                            </FormGrid>
                        ) : (
                        <FormGrid cols={2}>
                            <FormField label="From">
                                <Select placeholder="Select time" value={timeFrom} onChange={e => { setTimeFrom(e.target.value); setTimeTo(''); setClashError('') }}>
                                    {fromSlots.map(t => {
                                        const taken = clashesFor(t, nextSlot(t)).length > 0
                                        return <option key={t} value={t} disabled={taken}>{fmt12(t)}{taken ? ' · booked' : ''}</option>
                                    })}
                                </Select>
                            </FormField>
                            <FormField label="To">
                                <Select placeholder="Select time" value={timeTo} onChange={e => { setTimeTo(e.target.value); setClashError('') }} disabled={!timeFrom}>
                                    {toSlots.map(t => {
                                        const taken = clashesFor(timeFrom, t).length > 0
                                        return <option key={t} value={t} disabled={taken}>{fmt12(t)}{taken ? ' · booked' : ''}</option>
                                    })}
                                </Select>
                            </FormField>
                        </FormGrid>
                        )}
                        {!customTime && fromSlots.length === 0 && <span className="ui-form-error">No slots left today, pick another date.</span>}
                        {startPassed && !clashError && <span className="ui-form-error">Start time has already passed.</span>}
                        {endBeforeStart && <span className="ui-form-error">End time must be after the start time.</span>}

                        <FormField label="Notes (optional)">
                            <textarea
                                className="input"
                                rows={2}
                                style={{ resize: 'none' }}
                                placeholder="e.g. Focus on upper body, bring resistance bands…"
                                value={notes}
                                onChange={e => setNotes(e.target.value)}
                            />
                        </FormField>

                        {timeFrom && timeTo && !endBeforeStart && (
                            <div style={{ background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)', fontSize: 'var(--text-sm)' }}>
                                <span style={{ fontWeight: 700 }}>Session Summary:</span>{' '}
                                <span style={{ color: 'var(--accent)' }}>{fmt12(timeFrom)} – {fmt12(timeTo)}</span>
                                {' '}({(() => {
                                    const [fh, fm] = timeFrom.split(':').map(Number)
                                    const [th, tm] = timeTo.split(':').map(Number)
                                    return (th * 60 + tm) - (fh * 60 + fm)
                                })()} min)
                            </div>
                        )}

                        {clashError && <span className="ui-form-error">{clashError}</span>}

                        <FormActions align="between">
                            <button className="btn btn-secondary btn-sm" onClick={() => setStep(2)}>← Back</button>
                            <button
                                className={`btn btn-sm ${done ? 'btn-secondary' : 'btn-primary'}`}
                                disabled={!timeFrom || !timeTo || endBeforeStart || startPassed || done}
                                onClick={handleConfirm}
                                style={{ minWidth: 148, opacity: timeFrom && timeTo && !endBeforeStart && !startPassed ? 1 : 0.4 }}
                            >
                                {done ? '✓ Session Booked!' : 'Confirm Session'}
                            </button>
                        </FormActions>
                    </div>
                )}
            </div>
        </Modal>
    )
}

const navBtn = {
    background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)',
    padding: 4, borderRadius: 4, display: 'flex', alignItems: 'center',
}
