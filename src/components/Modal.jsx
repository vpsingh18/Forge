import { useEffect, useId, useRef } from 'react'
import './Modal.css'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Modal({ isOpen, onClose, title, children, className = '' }) {
    const titleId = useId()
    const dialogRef = useRef(null)

    // Lock body scroll while any modal is open — fixes background scroll bleed
    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden'
        }
        return () => {
            document.body.style.overflow = ''
        }
    }, [isOpen])

    // Move focus into the dialog on open (unless a child autofocused) and restore it on close
    useEffect(() => {
        if (!isOpen) return
        const previous = document.activeElement
        if (!dialogRef.current?.contains(document.activeElement)) dialogRef.current?.focus()
        return () => previous?.focus?.()
    }, [isOpen])

    useEffect(() => {
        if (!isOpen) return
        const onKey = e => {
            if (e.key === 'Escape') { onClose?.(); return }
            if (e.key !== 'Tab' || !dialogRef.current) return
            // Keep Tab focus cycling inside the dialog
            const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)]
            if (!items.length) { e.preventDefault(); return }
            const first = items[0]
            const last = items[items.length - 1]
            const active = document.activeElement
            if (e.shiftKey && (active === first || active === dialogRef.current)) { e.preventDefault(); last.focus() }
            else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) { e.preventDefault(); first.focus() }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
    }, [isOpen, onClose])

    if (!isOpen) return null

    return (
        <div className="modal-overlay animate-fade-in" onClick={onClose}>
            <div
                ref={dialogRef}
                className={`modal-content animate-scale-in ${className}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                onClick={e => e.stopPropagation()}
            >
                <div className="modal-header">
                    <h3 className="modal-title" id={titleId}>{title}</h3>
                    <button className="modal-close" onClick={onClose} aria-label="Close">×</button>
                </div>
                <div className="modal-body">
                    {children}
                </div>
            </div>
        </div>
    )
}
