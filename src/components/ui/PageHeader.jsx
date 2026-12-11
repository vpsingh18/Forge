/**
 * Unified page header ensuring consistent title typography, stacked subtitle, and right-aligned actions.
 */
export default function PageHeader({
    title,
    accentTitle,
    subtitle,
    actions,
    className = '',
    style,
}) {
    return (
        <header className={`page-header ${className}`.trim()} style={style}>
            <div>
                <h1>
                    <span>{title}</span>
                    {accentTitle ? (
                        <>
                            {' '}
                            <span className="text-gradient">{accentTitle}</span>
                        </>
                    ) : null}
                </h1>
                {subtitle ? <p>{subtitle}</p> : null}
            </div>
            {actions ? <div className="page-header-actions">{actions}</div> : null}
        </header>
    )
}
