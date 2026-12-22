import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarPlus, Download, MessageCircle, Pencil, Phone, Plus, RotateCcw, UserPlus, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { formatDate, generateUuid, daysUntil, downloadCsv, parseLocalDate, rankBySearch, todayISO, toISODate } from '../utils/helpers'
import { LEAD_SOURCES, LEAD_STATUSES, LOST_REASONS, MEMBER_GOALS, computeLeadReport, dueFollowUps, isOpenLead, phoneKey, whatsappUrl } from '../utils/leads'
import Modal from '../components/Modal'
import StatCard from '../components/StatCard'
import PageContainer from '../layouts/PageContainer'
import { PageHeader, Card, DataTable, DateInput, FormField, FormGrid, FormActions, Select, EmptyState } from '../components/ui'
import './Leads.css'

const inDays = n => {
    const d = parseLocalDate(todayISO())
    d.setDate(d.getDate() + n)
    return toISODate(d)
}

const OPEN_STATUSES = Object.keys(LEAD_STATUSES).filter(s => s !== 'converted' && s !== 'lost')

// Shared by the owner and trainers; only the owner can convert a lead, because only the owner adds members
export default function Leads() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const navigate = useNavigate()
    const isOwner = user?.role === 'owner'
    const { leads } = state

    const [search, setSearch] = useState('')
    const [params] = useSearchParams()
    const [statusFilter, setStatusFilter] = useState(Object.hasOwn(LEAD_STATUSES, params.get('status')) ? params.get('status') : 'open')
    const [sourceFilter, setSourceFilter] = useState('all')
    // modal: null | { type: 'add' | 'edit' | 'contacted' | 'lost', form }
    const [modal, setModal] = useState(null)

    const today = todayISO()
    const thisMonth = today.slice(0, 7)
    const inThisMonth = iso => Boolean(iso) && toISODate(new Date(iso)).startsWith(thisMonth)
    const count = test => leads.filter(test).length
    const due = dueFollowUps(leads, today)

    const visible = rankBySearch(
        leads.filter(l =>
            (statusFilter === 'all' || (statusFilter === 'open' ? isOpenLead(l) : l.status === statusFilter)) &&
            (sourceFilter === 'all' || l.source === sourceFilter)),
        l => [l.name, l.phone],
        search,
    )

    const form = modal?.form
    const setField = (key, value) => setModal(prev => ({ ...prev, form: { ...prev.form, [key]: value } }))
    const closeModal = () => setModal(null)
    const update = (lead, patch) => dispatch({ type: 'UPDATE_LEAD', payload: { id: lead.id, ...patch } })

    const editing = modal?.type === 'add' || modal?.type === 'edit'
    const key = editing ? phoneKey(form.phone) : ''
    const duplicate = key.length >= 7 && leads.find(l => l.id !== form.id && phoneKey(l.phone) === key)
    const phoneError = !editing || !form.phone ? ''
        : key.length < 7 ? 'Enter a valid phone number'
            : duplicate ? `${duplicate.name} already has this number (${LEAD_STATUSES[duplicate.status].label})` : ''
    const canSave = editing && form.name.trim() && form.phone && !phoneError

    const handleSave = (e) => {
        e.preventDefault()
        if (!canSave) return
        const lead = { ...form, name: form.name.trim(), phone: form.phone.trim() }
        if (modal.type === 'add') {
            dispatch({ type: 'ADD_LEAD', payload: { ...lead, id: generateUuid(), createdAt: new Date().toISOString() } })
        } else {
            // Setting a trial date moves an earlier-stage lead to "Trial booked"
            if (lead.trialDate && (lead.status === 'new' || lead.status === 'contacted')) lead.status = 'trial_booked'
            if (lead.source !== 'referral') lead.referredBy = null
            dispatch({ type: 'UPDATE_LEAD', payload: lead })
        }
        closeModal()
    }

    const handleContacted = (e) => {
        e.preventDefault()
        update(form, {
            lastContactedAt: new Date().toISOString(),
            nextFollowUp: form.nextFollowUp,
            ...(form.status === 'new' ? { status: 'contacted' } : {}),
        })
        closeModal()
    }

    const handleLost = (e) => {
        e.preventDefault()
        update(form, { status: 'lost', lostReason: form.lostReason, archivedAt: new Date().toISOString(), nextFollowUp: '' })
        closeModal()
    }

    const openAdd = () => setModal({ type: 'add', form: { name: '', phone: '', source: 'walk_in', status: 'new', nextFollowUp: inDays(1) } })
    const openContacted = lead => setModal({ type: 'contacted', form: { ...lead, nextFollowUp: inDays(3) } })
    const reopen = lead => update(lead, { status: 'contacted', lostReason: null, archivedAt: null, nextFollowUp: today })
    const convert = lead => navigate('/owner/members', { state: { convertLead: lead } })

    const trainerName = id => state.trainers.find(t => t.id === id)?.name || ''
    const handleExport = () => downloadCsv(
        `forge-leads-${today}.csv`,
        ['Name', 'Phone', 'Email', 'Source', 'Goal', 'Status', 'Next Follow-up', 'Trial Date', 'Trial Trainer', 'Lost Reason', 'Added On', 'Converted On', 'Notes'],
        visible.map(l => [
            l.name, l.phone, l.email, LEAD_SOURCES[l.source], l.goal, LEAD_STATUSES[l.status].label, l.nextFollowUp, l.trialDate,
            trainerName(l.trialTrainerId), LOST_REASONS[l.lostReason], toISODate(new Date(l.createdAt)),
            l.convertedAt ? toISODate(new Date(l.convertedAt)) : '', l.notes,
        ]),
    )

    const contactLinks = lead => (
        <>
            <a className="btn btn-secondary btn-sm" href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${lead.name}`} title="Call"><Phone size={14} /></a>
            <a className="btn btn-secondary btn-sm" href={whatsappUrl(lead.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${lead.name}`} title="WhatsApp"><MessageCircle size={14} /></a>
        </>
    )

    const columns = [
        {
            key: 'name', label: 'Lead', render: l => (
                <div>
                    <div className="leads-name">{l.name}</div>
                    <div className="leads-sub">{l.phone}{l.goal ? ` · ${l.goal}` : ''}</div>
                </div>
            ),
        },
        { key: 'source', label: 'Source', render: l => LEAD_SOURCES[l.source] },
        {
            key: 'status', label: 'Status', render: l => (
                <div>
                    <span className={`tag ${LEAD_STATUSES[l.status].tag}`}>{LEAD_STATUSES[l.status].label}</span>
                    {l.status === 'lost' && l.lostReason && <div className="leads-sub">{LOST_REASONS[l.lostReason]}</div>}
                </div>
            ),
        },
        { key: 'nextFollowUp', label: 'Next follow-up', render: l => (l.nextFollowUp ? formatDate(l.nextFollowUp) : '—') },
        {
            key: 'trial', label: 'Trial', render: l => (l.trialDate
                ? <div>{formatDate(l.trialDate)}<div className="leads-sub">{trainerName(l.trialTrainerId)}</div></div>
                : '—'),
        },
        {
            key: 'actions', label: 'Actions', align: 'right', render: l => (
                <div className="leads-actions">
                    {isOpenLead(l) && contactLinks(l)}
                    {isOpenLead(l) && isOwner && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => convert(l)}><UserPlus size={14} /> Convert</button>
                    )}
                    {isOpenLead(l) && !isOwner && l.status !== 'ready' && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => update(l, { status: 'ready' })} title="Tells the owner to add them as a member"><UserPlus size={14} /> Ready to join</button>
                    )}
                    {l.status !== 'converted' && l.status !== 'lost' && (
                        <>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'edit', form: { ...l } })} aria-label={`Edit ${l.name}`} title="Edit"><Pencil size={14} /></button>
                            <button type="button" className="btn btn-ghost btn-sm btn-danger-text" onClick={() => setModal({ type: 'lost', form: { ...l, lostReason: 'price' } })} aria-label={`Mark ${l.name} as lost`} title="Mark lost"><X size={14} /></button>
                        </>
                    )}
                    {l.status === 'lost' && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => reopen(l)}><RotateCcw size={14} /> Reopen</button>
                    )}
                </div>
            ),
        },
    ]

    const report = isOwner && leads.length > 0 ? computeLeadReport(leads) : null

    return (
        <PageContainer>
            <PageHeader
                title="Lead"
                accentTitle="Pipeline"
                subtitle="Turn enquiries into members"
                actions={
                    <>
                        {isOwner && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={handleExport} disabled={visible.length === 0} title="Export the leads shown">
                                <Download size={16} /> Export CSV
                            </button>
                        )}
                        <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}><Plus size={16} /> Add Lead</button>
                    </>
                }
            />

            <div className="leads-pipeline">
                <StatCard label="New" value={count(l => l.status === 'new')} />
                <StatCard label="Contacted" value={count(l => l.status === 'contacted')} />
                <StatCard label="Trial" value={count(l => l.status === 'trial_booked' || l.status === 'trial_done')} />
                <StatCard label="Ready to Join" value={count(l => l.status === 'ready')} />
                <StatCard label="Converted" value={count(l => l.status === 'converted' && inThisMonth(l.convertedAt))} sub="This month" />
                <StatCard label="Lost" value={count(l => l.status === 'lost' && inThisMonth(l.archivedAt))} sub="This month" />
            </div>

            <Card title="Follow-ups Due" subtitle={due.length ? `${due.length} to contact today` : 'Nothing due today'}>
                {due.map(l => (
                    <div key={l.id} className="leads-due-row">
                        <div className="leads-due-info">
                            <div className="leads-name">{l.name}</div>
                            <div className="leads-sub">{l.phone} · {LEAD_STATUSES[l.status].label}{l.notes ? ` · ${l.notes}` : ''}</div>
                        </div>
                        {l.nextFollowUp < today && <span className="tag tag-danger">{-daysUntil(l.nextFollowUp)}d overdue</span>}
                        <div className="leads-actions">
                            {contactLinks(l)}
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => openContacted(l)}><CalendarPlus size={14} /> Mark contacted</button>
                        </div>
                    </div>
                ))}
            </Card>

            <Card
                title="Leads"
                subtitle={`${visible.length} shown`}
                headerActions={
                    <>
                        <input className="input input-sm" style={{ width: 180 }} placeholder="Search name or phone..." aria-label="Search leads" value={search} onChange={e => setSearch(e.target.value)} />
                        <Select size="sm" style={{ width: 140 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                            <option value="open">Open leads</option>
                            <option value="all">All statuses</option>
                            {Object.entries(LEAD_STATUSES).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}
                        </Select>
                        <Select size="sm" style={{ width: 140 }} value={sourceFilter} onChange={e => setSourceFilter(e.target.value)}>
                            <option value="all">All sources</option>
                            {Object.entries(LEAD_SOURCES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </Select>
                    </>
                }
            >
                <DataTable
                    columns={columns}
                    data={visible}
                    emptyState={<EmptyState compact variant="plain" title={leads.length ? 'No leads match' : 'No leads yet'} description={leads.length ? 'Try another search or filter.' : 'Add an enquiry as soon as someone walks in, calls or messages.'} />}
                />
            </Card>

            {report && (
                <div className="grid-2">
                    <Card title="Conversion" subtitle="All leads so far">
                        <DataTable
                            columns={[{ key: 'label', label: 'Stage' }, { key: 'count', label: 'Leads', align: 'right' }, { key: 'share', label: 'Of enquiries', align: 'right' }]}
                            data={[['Enquiries', 'enquiries'], ['Contacted', 'contacted'], ['Trial', 'trials'], ['Joined', 'converted']].map(([label, k]) => ({
                                id: k, label, count: report.funnel[k], share: `${Math.round(report.funnel[k] / report.funnel.enquiries * 100)}%`,
                            }))}
                        />
                        <p className="leads-sub" style={{ marginTop: 'var(--space-3)' }}>
                            Trial to member: {report.trialConversion == null ? '—' : `${report.trialConversion}%`} · Average days to join: {report.avgDaysToConvert ?? '—'} · Overdue follow-ups: {due.filter(l => l.nextFollowUp < today).length}
                        </p>
                    </Card>
                    <Card title="Leads by Source">
                        <DataTable
                            columns={[
                                { key: 'label', label: 'Source' },
                                { key: 'total', label: 'Leads', align: 'right' },
                                { key: 'converted', label: 'Joined', align: 'right' },
                                { key: 'rate', label: 'Conversion', align: 'right', render: r => `${r.rate}%` },
                            ]}
                            data={report.bySource}
                        />
                        {report.lostReasons.length > 0 && (
                            <p className="leads-sub" style={{ marginTop: 'var(--space-3)' }}>
                                Lost because of: {report.lostReasons.map(r => `${r.label} (${r.count})`).join(', ')}
                            </p>
                        )}
                    </Card>
                </div>
            )}

            <Modal isOpen={editing} onClose={closeModal} title={modal?.type === 'add' ? 'Add Lead' : 'Edit Lead'}>
                {editing && (
                    <form className="ui-form" onSubmit={handleSave}>
                        <FormField label="Name" htmlFor="lead-name" required>
                            <input id="lead-name" className="input" value={form.name} onChange={e => setField('name', e.target.value)} />
                        </FormField>
                        <FormGrid>
                            <FormField label="Phone" htmlFor="lead-phone" required error={phoneError}>
                                <input id="lead-phone" className="input" type="tel" value={form.phone} onChange={e => setField('phone', e.target.value)} />
                            </FormField>
                            <FormField label="Source">
                                <Select value={form.source} onChange={e => setField('source', e.target.value)}>
                                    {Object.entries(LEAD_SOURCES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                </Select>
                            </FormField>
                        </FormGrid>
                        {modal.type === 'edit' && (
                            <>
                                {form.source === 'referral' && (
                                    <FormField label="Referred by">
                                        <Select value={form.referredBy || ''} onChange={e => setField('referredBy', e.target.value || null)}>
                                            <option value="">Not recorded</option>
                                            {state.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                                        </Select>
                                    </FormField>
                                )}
                                <FormGrid>
                                    <FormField label="Email" htmlFor="lead-email">
                                        <input id="lead-email" className="input" type="email" value={form.email} onChange={e => setField('email', e.target.value)} />
                                    </FormField>
                                    <FormField label="Goal">
                                        <Select value={form.goal || ''} onChange={e => setField('goal', e.target.value)}>
                                            <option value="">Not recorded</option>
                                            {MEMBER_GOALS.map(g => <option key={g} value={g}>{g}</option>)}
                                        </Select>
                                    </FormField>
                                    <FormField label="Status">
                                        <Select value={form.status} onChange={e => setField('status', e.target.value)}>
                                            {OPEN_STATUSES.map(s => <option key={s} value={s}>{LEAD_STATUSES[s].label}</option>)}
                                        </Select>
                                    </FormField>
                                    <FormField label="Next follow-up">
                                        <DateInput value={form.nextFollowUp} onChange={e => setField('nextFollowUp', e.target.value)} />
                                    </FormField>
                                    <FormField label="Trial date">
                                        <DateInput value={form.trialDate} onChange={e => setField('trialDate', e.target.value)} />
                                    </FormField>
                                    <FormField label="Trial trainer">
                                        <Select value={form.trialTrainerId || ''} onChange={e => setField('trialTrainerId', e.target.value || null)}>
                                            <option value="">Not assigned</option>
                                            {state.trainers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                                        </Select>
                                    </FormField>
                                </FormGrid>
                                <FormField label="Notes" htmlFor="lead-notes">
                                    <textarea id="lead-notes" className="input" rows={3} value={form.notes} onChange={e => setField('notes', e.target.value)} />
                                </FormField>
                            </>
                        )}
                        <FormActions>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={closeModal}>Cancel</button>
                            <button type="submit" className="btn btn-primary btn-sm" disabled={!canSave}>{modal.type === 'add' ? 'Add Lead' : 'Save Changes'}</button>
                        </FormActions>
                    </form>
                )}
            </Modal>

            <Modal isOpen={modal?.type === 'contacted'} onClose={closeModal} title={`Contacted ${form?.name || ''}`}>
                {modal?.type === 'contacted' && (
                    <form className="ui-form" onSubmit={handleContacted}>
                        <FormField label="Next follow-up" hint="When should this lead come back to the due list?">
                            <DateInput value={form.nextFollowUp} min={today} onChange={e => setField('nextFollowUp', e.target.value)} />
                        </FormField>
                        <FormActions>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={closeModal}>Cancel</button>
                            <button type="submit" className="btn btn-primary btn-sm">Save</button>
                        </FormActions>
                    </form>
                )}
            </Modal>

            <Modal isOpen={modal?.type === 'lost'} onClose={closeModal} title={`Mark ${form?.name || ''} as Lost`}>
                {modal?.type === 'lost' && (
                    <form className="ui-form" onSubmit={handleLost}>
                        <FormField label="Reason" hint="The lead is kept for your reports and can be reopened.">
                            <Select value={form.lostReason} onChange={e => setField('lostReason', e.target.value)}>
                                {Object.entries(LOST_REASONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </Select>
                        </FormField>
                        <FormActions>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={closeModal}>Cancel</button>
                            <button type="submit" className="btn btn-danger btn-sm">Mark Lost</button>
                        </FormActions>
                    </form>
                )}
            </Modal>
        </PageContainer>
    )
}
