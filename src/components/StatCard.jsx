import './StatCard.css'

export default function StatCard({ label, value, trend, trendDirection = 'up', trendVariant, sub, alert }) {
    return (
        <div className="stat-card" style={{ position: 'relative', paddingBottom: alert ? '40px' : 'var(--space-6)', overflow: 'hidden' }}>
            <div className="stat-card-header">
                <span className="stat-card-label">{label}</span>
                {trend && (
                    <span className={`tag ${trendVariant ? `tag-${trendVariant}` : trendDirection === 'up' ? 'tag-success' : 'tag-danger'}`}>
                        {trendDirection === 'up' ? '↑' : trendDirection === 'down' ? '↓' : ''} {trend}
                    </span>
                )}
            </div>
            <div className="stat-card-value font-mono">{value}</div>
            {sub && <div className="stat-card-sub" style={{ marginBottom: alert ? 'var(--space-2)' : 0 }}>{sub}</div>}
            
            {alert && (
                <div style={{
                    position: 'absolute',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    padding: '8px 16px',
                    background: `var(--${alert.type || 'warning'}-bg)`,
                    color: `var(--${alert.type || 'warning'})`,
                    borderTop: `1px solid var(--border)`,
                    fontSize: 11,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                }}>
                    <span style={{ fontSize: 12 }}>{alert.icon || '⚠️'}</span> {alert.text}
                </div>
            )}
        </div>
    )
}
