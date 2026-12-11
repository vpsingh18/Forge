import { createElement } from 'react'
import './Card.css'

/**
 * Shared Card wrapper unifying `.card` / `.card-flat`, padding scales, accent borders, and card headers.
 */
export default function Card({
    variant = 'flat',
    padding = 'default',
    accentPosition = 'none',
    accentColor = 'var(--accent)',
    title,
    subtitle,
    headerActions,
    as = 'div',
    className = '',
    style,
    children,
    ...rest
}) {
    const baseClass = variant === 'interactive' ? 'card' : 'card-flat'
    const paddingClass =
        padding === 'compact'
            ? 'ui-card--compact'
            : padding === 'none'
              ? 'ui-card--none'
              : ''

    const accentStyle =
        accentPosition === 'left'
            ? { borderLeft: `3px solid ${accentColor}` }
            : accentPosition === 'top'
              ? { borderTop: `3px solid ${accentColor}` }
              : undefined

    return createElement(
        as,
        {
            className: `${baseClass} ${paddingClass} ${className}`.trim(),
            style: { ...accentStyle, ...style },
            ...rest,
        },
        (title || subtitle || headerActions) && (
            <div className="ui-card-header">
                <div>
                    {title ? <h3 className="ui-card-title">{title}</h3> : null}
                    {subtitle ? <p className="ui-card-subtitle">{subtitle}</p> : null}
                </div>
                {headerActions ? <div className="ui-card-actions">{headerActions}</div> : null}
            </div>
        ),
        children
    )
}
