import { Children, Fragment, isValidElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import './Select.css'

function extractOptionsFromChildren(children) {
    const result = []
    Children.forEach(children, child => {
        if (!isValidElement(child)) return
        if (child.type === Fragment) {
            result.push(...extractOptionsFromChildren(child.props.children))
            return
        }
        if (child.type === 'option') {
            const val = child.props.value !== undefined ? String(child.props.value) : String(child.props.children ?? '')
            const label = child.props.children ?? val
            result.push({
                value: val,
                label,
                disabled: Boolean(child.props.disabled),
            })
        }
    })
    return result
}

function normalizeOptions(options, children) {
    if (Array.isArray(options)) {
        return options.map(opt =>
            typeof opt === 'object' && opt !== null
                ? { value: String(opt.value), label: opt.label ?? String(opt.value), disabled: Boolean(opt.disabled) }
                : { value: String(opt), label: String(opt), disabled: false }
        )
    }
    return extractOptionsFromChildren(children)
}

/**
 * Custom Forge-themed dropdown replacing native <select> with inset chevron and viewport-aware up/down placement.
 */
export default function Select({
    value,
    onChange,
    options,
    children,
    placeholder = 'Select...',
    size = 'md',
    disabled = false,
    name,
    id,
    className = '',
    style,
}) {
    const [open, setOpen] = useState(false)
    const [highlightedIndex, setHighlightedIndex] = useState(-1)
    const [menuPos, setMenuPos] = useState({
        placement: 'down',
        top: 0,
        bottom: 0,
        left: 0,
        width: 180,
        maxHeight: 240,
        themeClass: 'theme-owner',
    })

    const triggerRef = useRef(null)
    const menuRef = useRef(null)

    const items = useMemo(() => normalizeOptions(options, children), [options, children])
    const stringValue = value !== undefined && value !== null ? String(value) : ''
    const selectedIndex = items.findIndex(item => item.value === stringValue)
    const selectedItem = selectedIndex >= 0 ? items[selectedIndex] : null

    const isSmall = size === 'sm' || className.includes('input-sm')
    const safeClassName = className
        .split(/\s+/)
        .filter(c => c && c !== 'input' && c !== 'input-sm')
        .join(' ')

    const updatePosition = useCallback(() => {
        const trigger = triggerRef.current
        if (!trigger) return

        const rect = trigger.getBoundingClientRect()
        const margin = 12
        const gap = 6
        const maxDesiredHeight = Math.min(260, Math.max(44, items.length * 36 + 14))

        // Inside a popup the menu must stay within the popup's box; elsewhere, within the window
        const modal = trigger.closest('.modal-content')?.getBoundingClientRect()
        const bound = modal || { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth }

        const spaceBelow = bound.bottom - rect.bottom - gap - margin
        const spaceAbove = rect.top - bound.top - gap - margin

        const openUp = spaceBelow < maxDesiredHeight && spaceAbove > spaceBelow
        const availableHeight = openUp ? spaceAbove : spaceBelow
        const maxHeight = Math.max(modal ? 72 : 110, Math.min(260, availableHeight))

        const width = Math.max(rect.width, 150)
        const clampedWidth = Math.min(width, bound.right - bound.left - margin * 2)
        const left = Math.max(bound.left + margin, Math.min(rect.left, bound.right - clampedWidth - margin))

        const themeContainer = trigger.closest('.theme-owner, .theme-trainer, .theme-member')
        const themeClass = themeContainer?.classList.contains('theme-trainer')
            ? 'theme-trainer'
            : themeContainer?.classList.contains('theme-member')
              ? 'theme-member'
              : 'theme-owner'

        setMenuPos({
            placement: openUp ? 'up' : 'down',
            top: rect.bottom + gap,
            bottom: window.innerHeight - rect.top + gap,
            left,
            width: clampedWidth,
            maxHeight,
            themeClass,
        })
    }, [items.length])

    useLayoutEffect(() => {
        if (!open) return
        updatePosition()
    }, [open, updatePosition])

    useEffect(() => {
        if (!open) return

        const handlePointerDown = (e) => {
            if (triggerRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return
            setOpen(false)
        }

        const handleScrollOrResize = (e) => {
            if (menuRef.current && e?.target && menuRef.current.contains(e.target)) return
            updatePosition()
        }

        const handleKey = (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation() // close only this menu, not an enclosing Modal
                setOpen(false)
                triggerRef.current?.focus()
            } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setHighlightedIndex(prev => {
                    let next = prev + 1
                    while (next < items.length && items[next]?.disabled) next += 1
                    return next < items.length ? next : prev
                })
            } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setHighlightedIndex(prev => {
                    let next = prev - 1
                    while (next >= 0 && items[next]?.disabled) next -= 1
                    return next >= 0 ? next : prev
                })
            } else if (e.key === 'Enter' && highlightedIndex >= 0) {
                e.preventDefault()
                const opt = items[highlightedIndex]
                if (opt && !opt.disabled) {
                    onChange?.({ target: { value: opt.value, name } })
                    setOpen(false)
                    triggerRef.current?.focus()
                }
            }
        }

        document.addEventListener('mousedown', handlePointerDown)
        document.addEventListener('keydown', handleKey, true)
        window.addEventListener('resize', handleScrollOrResize)
        window.addEventListener('scroll', handleScrollOrResize, true)

        return () => {
            document.removeEventListener('mousedown', handlePointerDown)
            document.removeEventListener('keydown', handleKey, true)
            window.removeEventListener('resize', handleScrollOrResize)
            window.removeEventListener('scroll', handleScrollOrResize, true)
        }
    }, [open, items, highlightedIndex, onChange, name, updatePosition])

    const handleToggle = () => {
        if (disabled) return
        if (!open) {
            setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0)
            updatePosition()
            setOpen(true)
        } else {
            setOpen(false)
        }
    }

    const handleSelect = (opt) => {
        if (opt.disabled) return
        onChange?.({ target: { value: opt.value, name } })
        setOpen(false)
        triggerRef.current?.focus()
    }

    const menuStyle = {
        left: menuPos.left,
        width: menuPos.width,
        maxHeight: menuPos.maxHeight,
        ...(menuPos.placement === 'up' ? { bottom: menuPos.bottom } : { top: menuPos.top }),
    }

    return (
        <div className={`ui-select ${safeClassName}`.trim()} style={style}>
            <button
                ref={triggerRef}
                id={id}
                type="button"
                className={`ui-select-trigger ${isSmall ? 'ui-select-trigger--sm' : ''}`.trim()}
                aria-haspopup="listbox"
                aria-expanded={open}
                disabled={disabled}
                onClick={handleToggle}
            >
                <span className={`ui-select-value ${!selectedItem ? 'ui-select-value--placeholder' : ''}`.trim()}>
                    {selectedItem ? selectedItem.label : placeholder}
                </span>
                <span className="ui-select-chevron" aria-hidden="true">
                    <ChevronDown size={isSmall ? 14 : 15} />
                </span>
            </button>

            {open && createPortal(
                <div
                    ref={menuRef}
                    role="listbox"
                    className={`ui-select-menu ${menuPos.themeClass} ${menuPos.placement === 'up' ? 'ui-select-menu--up' : 'ui-select-menu--down'}`.trim()}
                    style={menuStyle}
                >
                    {items.map((opt, idx) => {
                        const isSelected = opt.value === stringValue
                        const isHighlighted = idx === highlightedIndex
                        return (
                            <button
                                key={`${opt.value}-${idx}`}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                disabled={opt.disabled}
                                className={`ui-select-option ${isSelected ? 'ui-select-option--selected' : ''} ${isHighlighted ? 'ui-select-option--highlighted' : ''}`.trim()}
                                onMouseEnter={() => setHighlightedIndex(idx)}
                                onClick={() => handleSelect(opt)}
                            >
                                <span className="ui-select-option-label">{opt.label}</span>
                                {isSelected ? <Check size={13} /> : null}
                            </button>
                        )
                    })}
                </div>,
                document.body
            )}
        </div>
    )
}
