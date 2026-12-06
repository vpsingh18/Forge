import './EmptyState.css'

/**
 * Standardized empty / guard state across cards, lists, and pages.
 */
export default function EmptyState({
    icon,
    title,
    description,
    action,
    variant = 'card',
    compact = false,
    className = '',
    style,
}) {
    const surfaceClass =
        variant === 'card'
            ? 'card-flat'
            : variant === 'dashed'
              ? 'ui-empty-state--dashed'
              : ''

    return (
        <div
            className={`ui-empty-state ${surfaceClass} ${compact ? 'ui-empty-state--compact' : ''} ${className}`.trim()}
            style={style}
        >
            {icon ? <div className="ui-empty-state-icon">{icon}</div> : null}
            {title ? <div className="ui-empty-state-title">{title}</div> : null}
            {description ? <div className="ui-empty-state-desc">{description}</div> : null}
            {action ? <div className="ui-empty-state-action">{action}</div> : null}
        </div>
    )
}
