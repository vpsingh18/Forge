import { getInitials } from '../../utils/helpers'
import './Avatar.css'

/**
 * Shared Avatar component replacing per-module avatar classes and inline dimensions.
 */
export default function Avatar({
    name = '',
    initials,
    size = 'md',
    shape = 'circle',
    className = '',
    style,
}) {
    const label = initials || (name ? getInitials(name) : '?')
    const shapeClass = size === 'xl' && shape === 'rounded' ? '' : `ui-avatar--${shape}`

    return (
        <div
            className={`ui-avatar ui-avatar--${size} ${shapeClass} ${className}`.trim()}
            style={style}
        >
            {label}
        </div>
    )
}
