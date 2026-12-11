import { Children } from 'react'

/**
 * Responsive grid for StatCard items that matches track count (2, 3, or 4) so no trailing gaps appear.
 */
export default function StatGrid({ cols, className = '', style, children }) {
    const count = Children.count(children)
    const resolvedCols = cols ?? (count === 2 ? 2 : count === 3 ? 3 : 4)
    const modClass =
        resolvedCols === 2
            ? 'grid-stats--2'
            : resolvedCols === 3
              ? 'grid-stats--3'
              : ''

    return (
        <div className={`grid-stats ${modClass} ${className}`.trim()} style={style}>
            {children}
        </div>
    )
}
