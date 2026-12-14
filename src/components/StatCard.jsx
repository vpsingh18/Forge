import './StatCard.css'

export default function StatCard({ label, value, trend, trendDirection = 'up', trendVariant, sub, alert }) {
    const trendType = trendVariant || (trendDirection === 'up' ? 'success' : 'danger')
    const hasFooter = trend || alert
    return (
        <div className="stat-card" style={{ paddingBottom: hasFooter ? 0 : 'var(--space-6)' }}>
            <div className="stat-card-header">
                <span className="stat-card-label">{label}</span>
            </div>
            <div className="stat-card-value font-mono">{value}</div>
            {sub && <div className="stat-card-sub">{sub}</div>}

            {hasFooter && (
                <div className="stat-card-footer">
                    {trend && (
                        <div className={`stat-card-strip strip-${trendType}`}>
                            {trendDirection === 'up' ? '↑' : trendDirection === 'down' ? '↓' : ''} {trend}
                        </div>
                    )}
                    {alert && (
                        <div className={`stat-card-strip strip-${alert.type || 'warning'}`}>
                            <span style={{ fontSize: 12 }}>{alert.icon || '⚠️'}</span> {alert.text}
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}
