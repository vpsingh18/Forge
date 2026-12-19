import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Calendar } from 'lucide-react'
import MiniCalendar from '../MiniCalendar'
import { todayISO } from '../../utils/helpers'
import './Select.css'

const POPUP_WIDTH = 280
const POPUP_HEIGHT = 360

/**
 * Forge-themed replacement for native <input type="date">. Value is 'YYYY-MM-DD' (or ''),
 * onChange receives { target: { value } } so callers written for the native input keep working.
 */
export default function DateInput({ value, onChange, min, max, readOnly = false, disabled = false, placeholder = 'dd-mm-yyyy', style }) {
    const [open, setOpen] = useState(false)
    const [pos, setPos] = useState({ top: 0, left: 0, themeClass: 'theme-owner' })
    const triggerRef = useRef(null)
    const popupRef = useRef(null)

    const isOutOfRange = iso => Boolean((min && iso < min) || (max && iso > max))
    const today = todayISO()
    const display = value ? value.split('-').reverse().join('-') : ''

    const updatePosition = useCallback(() => {
        const trigger = triggerRef.current
        if (!trigger) return
        const rect = trigger.getBoundingClientRect()
        const margin = 12
        const gap = 6
        const spaceBelow = window.innerHeight - rect.bottom - gap - margin
        const openUp = spaceBelow < POPUP_HEIGHT && rect.top > spaceBelow
        const themeContainer = trigger.closest('.theme-owner, .theme-trainer, .theme-member')
        const themeClass = themeContainer?.classList.contains('theme-trainer')
            ? 'theme-trainer'
            : themeContainer?.classList.contains('theme-member') ? 'theme-member' : 'theme-owner'
        setPos({
            top: openUp ? Math.max(margin, rect.top - gap - POPUP_HEIGHT) : rect.bottom + gap,
            left: Math.max(margin, Math.min(rect.left, window.innerWidth - POPUP_WIDTH - margin)),
            themeClass,
        })
    }, [])

    useLayoutEffect(() => {
        if (open) updatePosition()
    }, [open, updatePosition])

    useEffect(() => {
        if (!open) return
        const handlePointerDown = e => {
            if (triggerRef.current?.contains(e.target) || popupRef.current?.contains(e.target)) return
            setOpen(false)
        }
        const handleKey = e => {
            if (e.key !== 'Escape') return
            e.stopPropagation() // close only this popup, not an enclosing Modal
            setOpen(false)
            triggerRef.current?.focus()
        }
        document.addEventListener('mousedown', handlePointerDown)
        document.addEventListener('keydown', handleKey, true)
        window.addEventListener('resize', updatePosition)
        window.addEventListener('scroll', updatePosition, true)
        return () => {
            document.removeEventListener('mousedown', handlePointerDown)
            document.removeEventListener('keydown', handleKey, true)
            window.removeEventListener('resize', updatePosition)
            window.removeEventListener('scroll', updatePosition, true)
        }
    }, [open, updatePosition])

    const pick = iso => {
        onChange?.({ target: { value: iso } })
        setOpen(false)
        triggerRef.current?.focus()
    }

    const footerBtn = disabledBtn => ({
        background: 'none', border: 'none', padding: '4px 6px', fontSize: 'var(--text-xs)', fontWeight: 700,
        fontFamily: 'var(--font-mono)', color: 'var(--accent)', cursor: disabledBtn ? 'default' : 'pointer', opacity: disabledBtn ? 0.4 : 1,
    })

    return (
        <div className="ui-select">
            <button
                ref={triggerRef}
                type="button"
                className="ui-select-trigger"
                aria-haspopup="dialog"
                aria-expanded={open}
                disabled={disabled}
                onClick={() => !readOnly && setOpen(o => !o)}
                style={{ ...(readOnly ? { cursor: 'default' } : null), ...style }}
            >
                <span className={`ui-select-value ${!display ? 'ui-select-value--placeholder' : ''}`.trim()}>
                    {display || placeholder}
                </span>
                <span className="ui-select-chevron" aria-hidden="true" style={{ transform: 'translateY(-50%)' }}>
                    <Calendar size={15} />
                </span>
            </button>

            {open && createPortal(
                <div
                    ref={popupRef}
                    role="dialog"
                    className={`ui-select-menu ui-select-menu--down ${pos.themeClass}`}
                    style={{ top: pos.top, left: pos.left, width: POPUP_WIDTH, padding: 0, overflow: 'hidden' }}
                >
                    <MiniCalendar selected={value} onChange={pick} isDisabled={isOutOfRange} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 var(--space-3) var(--space-3)', background: 'var(--bg-input)' }}>
                        <button type="button" style={footerBtn(false)} onClick={() => pick('')}>Clear</button>
                        <button type="button" style={footerBtn(isOutOfRange(today))} disabled={isOutOfRange(today)} onClick={() => pick(today)}>Today</button>
                    </div>
                </div>,
                document.body
            )}
        </div>
    )
}
