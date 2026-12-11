import './PageContainer.css'

/**
 * Shared page wrapper providing uniform spacing, animations, and width/height variants.
 */
export default function PageContainer({
    variant = 'default',
    className = '',
    style,
    children,
}) {
    const variantClass =
        variant === 'narrow'
            ? 'page-container--narrow'
            : variant === 'fullHeight'
              ? 'page-container--full-height'
              : ''

    return (
        <div
            className={`page-container animate-fade-in-up ${variantClass} ${className}`.trim()}
            style={style}
        >
            {children}
        </div>
    )
}
