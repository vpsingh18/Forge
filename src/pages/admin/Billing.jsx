import { useGyms } from '../../hooks/useGyms'
import { gymKpis, gymStatus, localDay, TRIAL_ENDING_DAYS } from '../../utils/gyms'
import StatCard from '../../components/StatCard'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable } from '../../components/ui'

const GYM_COLUMNS = [
    { key: 'name', label: 'Gym', cellStyle: { fontWeight: 600 } },
    {
        key: 'owner', label: 'Owner', render: g => (
            <div>{g.owner_name || '—'}<div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{g.owner_email}</div></div>
        ),
    },
]

export default function Billing() {
    const { gyms, error } = useGyms()
    const kpis = gyms && gymKpis(gyms)
    const withStatus = key => (gyms || []).filter(g => gymStatus(g).key === key)
    const loadingText = error || 'Loading...'

    return (
        <PageContainer>
            <PageHeader title="GYM" accentTitle="BILLING" subtitle="Who pays, who is on trial and who needs a reminder" />

            <StatGrid cols={3}>
                <StatCard
                    label="Paying Gyms"
                    value={kpis?.paid ?? '—'}
                    trend={kpis && `${kpis.total ? Math.round(kpis.paid / kpis.total * 100) : 0}% of all gyms`}
                    trendDirection="none"
                    trendVariant="success"
                    sub="Subscription active"
                />
                <StatCard
                    label="On Trial"
                    value={kpis?.trial ?? '—'}
                    trend={kpis && `${kpis.trialEnding} ending in ${TRIAL_ENDING_DAYS} days`}
                    trendDirection="none"
                    trendVariant={kpis?.trialEnding ? 'warning' : 'info'}
                    sub="Not paying yet"
                />
                <StatCard
                    label="Paying After Trial"
                    value={kpis?.paidAfterTrialPct == null ? '—' : `${kpis.paidAfterTrialPct}%`}
                    trend={kpis && `${kpis.paidAfterTrial} of ${kpis.pastTrial} gyms`}
                    trendDirection="none"
                    trendVariant="info"
                    sub={kpis && !kpis.pastTrial ? 'No trials have ended yet' : 'Gyms past their trial'}
                />
            </StatGrid>

            <Card title="Needs Payment" subtitle="Read-only gyms can't make changes until they pay">
                <DataTable
                    data={[...withStatus('readOnly'), ...withStatus('due')]}
                    emptyText={gyms ? 'No gym owes a payment.' : loadingText}
                    columns={[
                        ...GYM_COLUMNS,
                        { key: 'status', label: 'Status', render: g => { const s = gymStatus(g); return <span className={`tag ${s.tag}`}>{s.label}</span> } },
                    ]}
                />
            </Card>

            <Card title="On Trial" subtitle="Ending soonest first">
                <DataTable
                    data={withStatus('trial').sort((a, b) => a.trial_days_left - b.trial_days_left)}
                    emptyText={gyms ? 'No gym is on trial.' : loadingText}
                    columns={[
                        ...GYM_COLUMNS,
                        { key: 'ends', label: 'Trial ends', render: g => localDay(g.trial_ends_at) },
                        {
                            key: 'left', label: 'Days left', align: 'right', render: g => (
                                <span style={g.trial_days_left <= TRIAL_ENDING_DAYS ? { color: 'var(--warning)', fontWeight: 700 } : undefined}>{g.trial_days_left}</span>
                            ),
                        },
                    ]}
                />
            </Card>
        </PageContainer>
    )
}
