import { useNavigate } from 'react-router-dom'
import { useGyms } from '../../hooks/useGyms'
import { gymAlerts, gymKpis } from '../../utils/gyms'
import StatCard from '../../components/StatCard'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable } from '../../components/ui'

export default function AdminDashboard() {
    const { gyms, error } = useGyms()
    const navigate = useNavigate()
    const kpis = gyms && gymKpis(gyms)

    return (
        <PageContainer>
            <PageHeader
                title="PLATFORM"
                accentTitle="OVERVIEW"
                subtitle={`${new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })} · All gyms on Forge`}
            />

            <StatGrid cols={4}>
                <StatCard
                    label="Monthly Recurring Revenue"
                    value={kpis?.mrr == null ? '—' : `₹${kpis.mrr.toLocaleString('en-IN')}`}
                    trend={kpis && `${kpis.monthly} monthly · ${kpis.yearly} yearly`}
                    trendDirection="none"
                    trendVariant="info"
                    sub="At list price, yearly plans ÷ 12"
                />
                <StatCard
                    label="Total Gyms"
                    value={kpis?.total ?? '—'}
                    trend={kpis && `+${kpis.newThisMonth} new this month`}
                    trendDirection="none"
                    trendVariant="success"
                    sub={kpis && `${kpis.founding} founding · ${kpis.free} free`}
                />
                <StatCard
                    label="Active Members"
                    value={kpis?.activeMembers ?? '—'}
                    trend={kpis && `Average ${kpis.avgMembers} per gym`}
                    trendDirection="none"
                    trendVariant="info"
                    sub="Across all gyms"
                />
                <StatCard
                    label="Needs Payment"
                    value={kpis ? kpis.due + kpis.readOnly : '—'}
                    trend={kpis && `${kpis.readOnly} read-only`}
                    trendDirection="none"
                    trendVariant={kpis?.readOnly ? 'danger' : 'info'}
                    sub={kpis && `${kpis.due} with payment due`}
                />
            </StatGrid>

            <Card title="Needs Attention">
                <DataTable
                    data={gyms && gymAlerts(gyms)}
                    emptyText={!gyms ? error || 'Loading...' : 'Nothing needs your attention.'}
                    columns={[
                        { key: 'name', label: 'Gym', cellStyle: { fontWeight: 600 } },
                        { key: 'label', label: 'Why', render: a => <span className={`tag ${a.tag}`} style={{ textTransform: 'none' }}>{a.label}</span> },
                        {
                            key: 'actions', label: '', align: 'right', render: a => (
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(a.to)}>
                                    {a.to === '/admin/billing' ? 'Open Billing' : 'Open Gyms'}
                                </button>
                            ),
                        },
                    ]}
                />
            </Card>
        </PageContainer>
    )
}
