import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, MessageCircle, Phone } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { buildPaymentHistory, downloadCsv, formatCurrency, formatDate, getMembershipPlansFromSettings, resolveMemberPlan, todayISO, toISODate } from '../../utils/helpers'
import { whatsappUrl } from '../../utils/leads'
import { activeDays, goalForWeek } from '../../utils/goals'
import {
    addDaysISO, averageTenureMonths, comebacks, earlyDropOff, engagement, expectedCollections, footfallByWeekday, gstByMonth, memberActivity, memberFlows,
    overdueDues, renewalRates, renewalsSaved, revenueSplit, trainerOutcomes, trainerReport, usesCheckIns, visitFrequency, winBack,
} from '../../utils/reports'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, StatGrid, DataTable } from '../../components/ui'
import StatCard from '../../components/StatCard'

const TABS = { money: 'Money', retention: 'Retention', attendance: 'Attendance', team: 'Team & engagement' }
const INACTIVE_DAYS = [7, 14, 30]
const monthLabel = month => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
const share = value => (value == null ? '—' : `${value}%`)

// A report table with its own CSV export. A column is exported unless csv is false; value(row) is the exported
// (unformatted) figure, and the shown one too unless render is given.
function ReportTable({ title, subtitle, file, columns, rows, emptyText, headerActions }) {
    const value = (col, row) => (col.value ? col.value(row) : row[col.key])
    const exported = columns.filter(c => c.csv !== false)
    return (
        <Card
            title={title}
            subtitle={subtitle}
            headerActions={
                <>
                    {headerActions}
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={rows.length === 0}
                        onClick={() => downloadCsv(`forge-${file}-${todayISO()}.csv`, exported.map(c => c.label), rows.map(r => exported.map(c => value(c, r))))}
                        aria-label={`Export ${title} as CSV`}
                        title="Export CSV"
                    >
                        <Download size={14} />
                    </button>
                </>
            }
        >
            <DataTable columns={columns.map(c => ({ ...c, render: c.render || (row => value(c, row) ?? '—') }))} data={rows} emptyText={emptyText} maxHeight={420} stickyHeader />
        </Card>
    )
}

export default function Reports() {
    const { state } = useApp()
    const [params, setParams] = useSearchParams()
    const tab = Object.hasOwn(TABS, params.get('tab')) ? params.get('tab') : 'money'
    const inactiveDays = INACTIVE_DAYS.find(d => String(d) === params.get('days')) || 7
    const { members, trainers, payments, settings, clientAttendance, renewals, sessions } = state
    const today = todayISO()
    const money = amount => formatCurrency(amount, settings?.currency)

    const activity = useMemo(() => memberActivity(members, clientAttendance), [members, clientAttendance])

    const memberCol = { key: 'name', label: 'Member', render: m => <span style={{ fontWeight: 600 }}>{m.name}</span> }
    const phoneCol = { key: 'phone', label: 'Phone', cellStyle: { whiteSpace: 'nowrap' } }
    const planCol = { key: 'plan', label: 'Plan', value: m => resolveMemberPlan(m, settings)?.name || '' }
    const expiryCol = { key: 'expiryDate', label: 'Expires', render: m => (m.expiryDate ? formatDate(m.expiryDate) : '—') }
    const contactCol = {
        key: 'contact', label: 'Contact', align: 'right', csv: false,
        render: m => (m.phone ? (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)' }}>
                <a className="btn btn-secondary btn-sm" href={`tel:${m.phone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${m.name}`} title="Call"><Phone size={14} /></a>
                <a className="btn btn-secondary btn-sm" href={whatsappUrl(m.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${m.name}`} title="WhatsApp"><MessageCircle size={14} /></a>
            </div>
        ) : '—'),
    }

    const renderMoney = () => {
        const expected = expectedCollections(members, settings)
        const dues = overdueDues(members, payments, settings)
        const expired = dues.filter(m => m.expiryDate && m.expiryDate < today)
        const current = dues.filter(m => !expired.includes(m))
        const duesCols = [memberCol, phoneCol, planCol, { key: 'daysDue', label: 'Days since plan start', align: 'right' }, { key: 'due', label: 'Owed', align: 'right', render: m => money(m.due) }, contactCol]
        const owed = rows => money(rows.reduce((s, m) => s + m.due, 0))
        const split = revenueSplit(buildPaymentHistory(payments, members, settings), addDaysISO(today, -29))
        const saved = renewalsSaved(renewals, state.renewalReminders, members, settings)
        const discounts = payments
            .filter(p => p.discount > 0 && toISODate(new Date(p.paidAt)) >= addDaysISO(today, -29))
            .map(p => ({ ...p, name: members.find(m => m.id === p.memberId)?.name || p.memberName || '—', paidOn: toISODate(new Date(p.paidAt)) }))
        const amountCols = label => [
            { key: 'label', label },
            { key: 'payments', label: 'Payments', align: 'right' },
            { key: 'amount', label: 'Amount', align: 'right', render: r => money(r.amount) },
        ]
        return (
            <>
                <StatGrid cols={3}>
                    <StatCard label="Expected, Next 30 Days" value={money(expected.reduce((s, m) => s + m.expected, 0))} sub={`${expected.length} renewal${expected.length === 1 ? '' : 's'} due`} />
                    <StatCard label="Unpaid Dues" value={owed(current)} sub={`${current.length} active, plus ${owed(expired)} from ${expired.length} expired`} />
                    <StatCard label="Collected, Last 30 Days" value={money(split.total)} sub="All payments" />
                    <StatCard label="Per Active Member" value={activity.length ? money(Math.round(split.total / activity.length)) : '—'} sub="Last 30 days" />
                    <StatCard label="Renewals Saved" value={money(saved.reduce((s, r) => s + r.value, 0))} sub={`${saved.length} renewed after a reminder, last 90 days`} />
                    <StatCard label="Discounts Given" value={money(discounts.reduce((s, p) => s + p.discount, 0))} sub={`${discounts.length} payment${discounts.length === 1 ? '' : 's'}, last 30 days`} />
                </StatGrid>
                <ReportTable
                    title="Expected Collections" subtitle="Memberships expiring in the next 30 days, at plan price" file="expected-collections" rows={expected}
                    emptyText="No memberships expire in the next 30 days."
                    columns={[memberCol, phoneCol, planCol, expiryCol, { key: 'expected', label: 'Expected', align: 'right', render: m => money(m.expected) }, contactCol]}
                />
                <ReportTable
                    title="Unpaid Dues: Active Members" subtitle="Plan price minus discount and payments for the current plan period" file="unpaid-dues-active" rows={current}
                    emptyText="No active member owes anything."
                    columns={duesCols}
                />
                <ReportTable
                    title="Unpaid Dues: Expired Members" subtitle="Still owed for a membership that has ended" file="unpaid-dues-expired" rows={expired}
                    emptyText="No expired member owes anything."
                    columns={duesCols}
                />
                {settings?.gstRegistered && Number(settings.gstRate) > 0 && (
                    <ReportTable
                        title="GST by Month" file="gst" rows={gstByMonth(payments, settings)}
                        subtitle={`All payments at ${settings.gstRate}%, ${settings.pricesIncludeGst ? 'GST included in the amounts recorded' : 'GST charged on top of the amounts recorded'}. Check with your accountant before filing`}
                        columns={[
                            { key: 'month', label: 'Month', render: r => monthLabel(r.month) },
                            { key: 'taxable', label: 'Taxable value', align: 'right', render: r => money(r.taxable) },
                            { key: 'gst', label: 'GST', align: 'right', render: r => money(r.gst) },
                            { key: 'total', label: 'Total', align: 'right', render: r => money(r.total) },
                        ]}
                    />
                )}
                <div className="grid-2">
                    <ReportTable
                        title="Renewals Saved" subtitle="Renewed within 45 days of a reminder, last 90 days" file="renewals-saved" rows={saved} emptyText="No renewals after a reminder yet."
                        columns={[memberCol, { key: 'remindedOn', label: 'Reminded', render: r => formatDate(r.remindedOn) }, { key: 'renewedOn', label: 'Renewed', render: r => formatDate(r.renewedOn) }, { key: 'value', label: 'Plan price', align: 'right', render: r => money(r.value) }]}
                    />
                    <ReportTable
                        title="Discounts Given" subtitle="Last 30 days" file="discounts" rows={discounts} emptyText="No discounts given."
                        columns={[memberCol, { key: 'paidOn', label: 'Paid on', render: p => formatDate(p.paidOn) }, { key: 'amount', label: 'Paid', align: 'right', render: p => money(p.amount) }, { key: 'discount', label: 'Discount', align: 'right', render: p => money(p.discount) }]}
                    />
                    <ReportTable title="Revenue by Plan" subtitle="Last 30 days, by the member’s current plan" file="revenue-by-plan" rows={split.byPlan} columns={amountCols('Plan')} emptyText="No payments yet." />
                    <ReportTable title="Revenue by Payment Method" subtitle="Last 30 days" file="revenue-by-method" rows={split.byMethod} columns={amountCols('Method')} emptyText="No payments yet." />
                    <ReportTable title="Membership vs Personal Training" subtitle="Last 30 days" file="revenue-by-type" rows={split.byType} columns={amountCols('Type')} emptyText="No payments yet." />
                </div>
            </>
        )
    }

    const renderRetention = () => {
        const tracksVisits = usesCheckIns(clientAttendance)
        const noVisits = 'Record check-ins to see this'
        const atRisk = activity.filter(m => tracksVisits && m.atRisk).sort((a, b) => b.daysAway - a.daysAway)
        const inactive = activity.filter(m => tracksVisits && m.daysAway >= inactiveDays).sort((a, b) => b.daysAway - a.daysAway)
        const tenure = averageTenureMonths(members)
        const early = earlyDropOff(members, clientAttendance)
        const lapsed = winBack(members)
        const back = comebacks(members, clientAttendance)
        const rejoined = renewals.filter(r => r.kind === 'rejoin' && toISODate(new Date(r.renewedAt)) >= addDaysISO(today, -180)).length
        const lastVisitCol = { key: 'lastVisit', label: 'Last visit', render: m => (m.lastVisit ? formatDate(m.lastVisit) : 'Never') }
        const rateCols = label => [
            { key: 'label', label },
            { key: 'due', label: 'Due', align: 'right' },
            { key: 'renewed', label: 'Renewed', align: 'right' },
            { key: 'rate', label: 'Rate', align: 'right', render: r => share(r.rate) },
        ]
        const planOf = id => resolveMemberPlan({ planId: id }, settings)?.id
        const byPlan = renewalRates(getMembershipPlansFromSettings(settings).map(p => ({
            id: p.id, label: p.name, hasMember: m => resolveMemberPlan(m, settings)?.id === p.id, hasRenewal: r => planOf(r.previousPlanId) === p.id,
        })), members, renewals)
        const trainerOf = new Map(members.map(m => [m.id, m.trainerId]))
        const byTrainer = renewalRates(trainers.map(t => ({
            id: t.id, label: t.name, hasMember: m => m.trainerId === t.id, hasRenewal: r => trainerOf.get(r.memberId) === t.id,
        })), members, renewals)
        return (
            <>
                <StatGrid cols={3}>
                    <StatCard label="At Risk" value={tracksVisits ? atRisk.length : '—'} sub={tracksVisits ? `of ${activity.length} active members` : noVisits} />
                    <StatCard label={`No Visit in ${inactiveDays}+ Days`} value={tracksVisits ? inactive.length : '—'} sub={tracksVisits ? 'Active members' : noVisits} />
                    <StatCard label="Average Tenure" value={tenure == null ? '—' : `${tenure} mo`} sub="Since they first joined" />
                    <StatCard label="Early Drop-Off" value={tracksVisits ? share(early.share) : '—'} sub={tracksVisits ? `${early.dropped} of ${early.cohort} stopped by month two` : noVisits} />
                    <StatCard label="Comebacks" value={share(back.share)} sub={`${back.returned} of ${back.breaks} breaks of 10+ days ended, last 90 days`} />
                </StatGrid>
                <ReportTable
                    title="At-Risk Members" subtitle="10+ days without a visit, or expiring within 30 days with visits down by half" file="at-risk-members" rows={atRisk}
                    emptyText={tracksVisits ? 'Nobody is at risk right now.' : `${noVisits}.`}
                    columns={[memberCol, phoneCol, { key: 'reason', label: 'Why', cellStyle: { minWidth: 200 } }, expiryCol, contactCol]}
                />
                <ReportTable
                    title="Inactive Members" subtitle={`Active membership, no visit for ${inactiveDays} days or more`} file={`inactive-${inactiveDays}-days`} rows={inactive}
                    emptyText={tracksVisits ? 'Everyone has visited recently.' : `${noVisits}.`}
                    headerActions={INACTIVE_DAYS.map(d => (
                        <button key={d} type="button" aria-pressed={d === inactiveDays} className={`btn btn-sm ${d === inactiveDays ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setParams({ tab, days: String(d) }, { replace: true })}>{d} days</button>
                    ))}
                    columns={[memberCol, phoneCol, lastVisitCol, { key: 'daysAway', label: 'Days away', align: 'right' }, expiryCol, contactCol]}
                />
                <ReportTable
                    title="Win Back" subtitle={`Expired 16 to 180 days ago. ${rejoined} lapsed member${rejoined === 1 ? ' has' : 's have'} rejoined in the last 180 days`} file="win-back" rows={lapsed}
                    emptyText="No lapsed members to win back."
                    columns={[memberCol, phoneCol, planCol, expiryCol, { key: 'daysLapsed', label: 'Days lapsed', align: 'right' }, contactCol]}
                />
                <ReportTable
                    title="Member Flow" subtitle="By month; churn is known once the 15-day grace period is over" file="member-flow" rows={memberFlows(members, renewals)}
                    columns={[
                        { key: 'month', label: 'Month', render: r => monthLabel(r.month) },
                        { key: 'joined', label: 'Joined', align: 'right' },
                        { key: 'renewed', label: 'Renewed', align: 'right' },
                        { key: 'churned', label: 'Churned', align: 'right' },
                    ]}
                />
                <div className="grid-2">
                    <ReportTable title="Renewal Rate by Plan" subtitle="Last 6 completed months" file="renewal-rate-by-plan" rows={byPlan} columns={rateCols('Plan')} />
                    <ReportTable title="Renewal Rate by Trainer" subtitle="Last 6 completed months, by current trainer" file="renewal-rate-by-trainer" rows={byTrainer} columns={rateCols('Trainer')} emptyText="No trainers added yet." />
                </div>
            </>
        )
    }

    const renderAttendance = () => (
        <div className="grid-2">
            <ReportTable
                title="Visit Frequency" subtitle="Active members by average visits a week, last 4 weeks" file="visit-frequency" rows={visitFrequency(activity)}
                columns={[{ key: 'label', label: 'Visits a week' }, { key: 'count', label: 'Members', align: 'right' }, { key: 'share', label: 'Share', align: 'right', render: r => share(r.share) }]}
            />
            <ReportTable
                title="Footfall by Weekday" subtitle="Average members per day, last 4 weeks" file="footfall-by-weekday" rows={footfallByWeekday(clientAttendance)}
                columns={[{ key: 'label', label: 'Day' }, { key: 'average', label: 'Members', align: 'right' }]}
            />
        </div>
    )

    const metGoal = (m, monday) => activeDays(m.id, clientAttendance, state.workoutLogs).filter(d => d >= monday && d < addDaysISO(monday, 7)).length
        >= goalForWeek(state.weeklyGoals, m.id, monday)

    const renderTeam = () => (
        <>
            <ReportTable
                title="Trainers" subtitle="PT sessions and PT revenue in the last 30 days; retention is clients whose membership is active" file="trainers"
                rows={trainers.map(t => trainerReport(t, { members, sessions, payments }))} emptyText="No trainers added yet."
                columns={[
                    { key: 'name', label: 'Trainer', render: t => <span style={{ fontWeight: 600 }}>{t.name}</span> },
                    { key: 'clients', label: 'Clients', align: 'right' },
                    { key: 'retention', label: 'Retention', align: 'right', render: t => share(t.retention) },
                    { key: 'booked', label: 'Booked', align: 'right' },
                    { key: 'completed', label: 'Completed', align: 'right' },
                    { key: 'cancelled', label: 'Cancelled', align: 'right' },
                    { key: 'noShow', label: 'No-show', align: 'right' },
                    { key: 'ptRevenue', label: 'PT revenue', align: 'right', render: t => money(t.ptRevenue) },
                ]}
            />
            <ReportTable
                title="Client Outcomes by Trainer" subtitle="Clients with 2+ readings that moved the way their goal needs, first log to latest: muscle for Strength, body fat for General Fitness, weight for other goals" file="client-outcomes"
                rows={trainers.map(t => trainerOutcomes(t, members, state.progressLogs))} emptyText="No trainers added yet."
                columns={[
                    { key: 'name', label: 'Trainer', render: t => <span style={{ fontWeight: 600 }}>{t.name}</span> },
                    { key: 'measured', label: 'Measured', align: 'right' },
                    { key: 'improved', label: 'Improved', align: 'right' },
                    { key: 'share', label: 'Share', align: 'right', render: t => share(t.share) },
                ]}
            />
            <ReportTable
                title="Member Engagement" file="engagement" rows={engagement(members, state.workoutLogs, state.challengeParticipants, state.challenges, metGoal)}
                columns={[
                    { key: 'label', label: 'Measure' },
                    { key: 'count', label: 'Count', align: 'right' },
                    { key: 'of', label: 'Out of', align: 'right' },
                    { key: 'share', label: 'Share', align: 'right', render: r => share(r.share) },
                ]}
            />
        </>
    )

    return (
        <PageContainer>
            <PageHeader
                title="Gym"
                accentTitle="Reports"
                subtitle="Who to act on today, and what it is worth"
                actions={Object.entries(TABS).map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={tab === key} className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setParams({ tab: key }, { replace: true })}>{label}</button>
                ))}
            />
            {{ money: renderMoney, retention: renderRetention, attendance: renderAttendance, team: renderTeam }[tab]()}
        </PageContainer>
    )
}
