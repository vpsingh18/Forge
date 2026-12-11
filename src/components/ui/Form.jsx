import './Form.css'

/**
 * Standardized form field wrapper with unified uppercase mono label, optional hint, and error state.
 */
export function FormField({
    label,
    htmlFor,
    required = false,
    hint,
    error,
    className = '',
    style,
    children,
}) {
    return (
        <div className={`ui-form-field ${className}`.trim()} style={style}>
            {label ? (
                <label className="ui-form-label" htmlFor={htmlFor}>
                    {label}
                    {required ? ' *' : ''}
                </label>
            ) : null}
            {children}
            {error ? <span className="ui-form-error">{error}</span> : null}
            {!error && hint ? <span className="ui-form-hint">{hint}</span> : null}
        </div>
    )
}

/**
 * Responsive 1-, 2-, or 3-column form grid collapsing to 1 column on narrow screens.
 */
export function FormGrid({ cols = 2, className = '', style, children }) {
    return (
        <div
            className={`ui-form-grid ui-form-grid--${cols} ${className}`.trim()}
            style={style}
        >
            {children}
        </div>
    )
}

/**
 * Standardized form action bar with consistent alignment, spacing, and optional top divider.
 */
export function FormActions({
    align = 'end',
    bordered = true,
    className = '',
    style,
    children,
}) {
    return (
        <div
            className={`ui-form-actions ui-form-actions--${align} ${bordered ? 'ui-form-actions--bordered' : ''} ${className}`.trim()}
            style={style}
        >
            {children}
        </div>
    )
}
