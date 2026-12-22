import { useEffect, useState } from 'react'
import { Check, Copy, LogOut, Pencil, Plus } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { createGymAccount, fetchAllGyms, updateGym } from '../services/supabaseService'
import { formatDate, toISODate } from '../utils/helpers'
import Modal from '../components/Modal'
import PageContainer from '../layouts/PageContainer'
import { PageHeader, Card, DataTable, FormField, FormActions } from '../components/ui'

const NEW_GYM = { gymName: '', ownerName: '', email: '', founding: false }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const localDay = iso => formatDate(toISODate(new Date(iso)))

function gymStatus(gym) {
    if (gym.billing_exempt) return { label: 'Free', tag: 'tag-info' }
    if (!gym.can_write) return { label: 'Read-only', tag: 'tag-danger' }
    if (gym.billing_status === 'active') return { label: 'Paid', tag: 'tag-success' }
    if (gym.on_trial) return { label: `Trial until ${localDay(gym.trial_ends_at)}`, tag: 'tag-warning' }
    return { label: 'Payment due', tag: 'tag-warning' }
}

const loadGyms = () => fetchAllGyms().then(({ gyms, error }) => ({
    // Clock comparison happens here, not during render
    gyms: gyms.map(g => ({ ...g, on_trial: new Date(g.trial_ends_at).getTime() > Date.now() })),
    error: error ? 'Could not load the gyms. Check your connection and reload the page.' : '',
}))

// Forge's own admin: lists gyms, adds them and changes their founding status and member limit. Sees no member details.
export default function Admin() {
    const { user, logout } = useAuth()
    const [data, setData] = useState(null) // { gyms, error }
    const [modal, setModal] = useState(null) // { type: 'add' | 'edit' | 'added', form }
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [copied, setCopied] = useState(false)

    useEffect(() => { loadGyms().then(setData) }, [])

    const form = modal?.form
    const open = (type, next) => { setModal({ type, form: next }); setError(''); setCopied(false) }
    const setField = (key, value) => setModal(prev => ({ ...prev, form: { ...prev.form, [key]: value } }))

    const handleAdd = async (e) => {
        e.preventDefault()
        setSaving(true)
        const gym = { ...form, gymName: form.gymName.trim(), ownerName: form.ownerName.trim(), email: form.email.trim().toLowerCase() }
        const result = await createGymAccount(gym)
        setSaving(false)
        if (result.error) { setError(result.error); return }
        open('added', { ...gym, ...result })
        loadGyms().then(setData)
    }

    const handleEdit = async (e) => {
        e.preventDefault()
        setSaving(true)
        const { error: saveErr } = await updateGym({ id: form.id, founding: form.founding, memberLimit: Number(form.memberLimit) })
        setSaving(false)
        if (saveErr) { setError(saveErr); return }
        setModal(null)
        loadGyms().then(setData)
    }

    const canAdd = form && modal.type === 'add' && form.gymName.trim() && form.ownerName.trim() && EMAIL_RE.test(form.email.trim())
    const limit = Number(form?.memberLimit)
    const limitOk = Number.isInteger(limit) && limit >= 1 && limit <= 100000
    const credentials = modal?.type === 'added'
        ? `${form.gymName} is ready on Forge.\nLogin: ${window.location.origin}/login\nEmail: ${form.email}\nTemporary password: ${form.tempPassword}\nYou will be asked to set your own password.` : ''

    const foundingField = (
        <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>
            <input type="checkbox" checked={Boolean(form?.founding)} onChange={e => setField('founding', e.target.checked)} />
            Founding gym{modal?.type === 'add' ? ' (30-day trial instead of 14)' : ''}
        </label>
    )
    const errorText = error && <span className="ui-form-error" role="alert">{error}</span>

    return (
        <div className="theme-owner" style={{ minHeight: '100vh', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
            <main style={{ maxWidth: 1200, margin: '0 auto', padding: 'var(--space-6) var(--space-4)' }}>
                <PageContainer>
                    <PageHeader
                        title="Forge"
                        accentTitle="Admin"
                        subtitle={`Signed in as ${user.email}`}
                        actions={
                            <>
                                <button type="button" className="btn btn-primary btn-sm" onClick={() => open('add', NEW_GYM)}><Plus size={16} /> Add Gym</button>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={logout}><LogOut size={14} /> Sign Out</button>
                            </>
                        }
                    />
                    <Card title="Gyms" subtitle={data && !data.error ? `${data.gyms.length} in total` : undefined}>
                        <DataTable
                            data={data?.gyms}
                            emptyText={!data ? 'Loading...' : data.error || 'No gyms yet. Add the first one.'}
                            columns={[
                                {
                                    key: 'name', label: 'Gym', render: g => (
                                        <span style={{ fontWeight: 600 }}>{g.name} {g.founding && <span className="tag tag-info">Founding</span>}</span>
                                    ),
                                },
                                {
                                    key: 'owner', label: 'Owner', render: g => (
                                        <div>{g.owner_name || '—'}<div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{g.owner_email}</div></div>
                                    ),
                                },
                                { key: 'created_at', label: 'Added', render: g => localDay(g.created_at) },
                                {
                                    key: 'members', label: 'Active members', align: 'right', render: g => (
                                        <span className={g.active_members > g.member_limit ? 'text-danger' : ''}>{g.active_members} of {g.member_limit}</span>
                                    ),
                                },
                                { key: 'status', label: 'Status', render: g => { const s = gymStatus(g); return <span className={`tag ${s.tag}`}>{s.label}</span> } },
                                {
                                    key: 'actions', label: '', align: 'right', render: g => (
                                        <button
                                            type="button" className="btn btn-ghost btn-sm" aria-label={`Edit ${g.name}`}
                                            onClick={() => open('edit', { id: g.id, name: g.name, founding: g.founding, memberLimit: String(g.member_limit) })}
                                        ><Pencil size={14} /> Edit</button>
                                    ),
                                },
                            ]}
                        />
                    </Card>
                </PageContainer>
            </main>

            <Modal isOpen={modal?.type === 'add'} onClose={() => setModal(null)} title="Add Gym">
                {modal?.type === 'add' && (
                    <form className="ui-form" onSubmit={handleAdd}>
                        <FormField label="Gym name" htmlFor="gym-name" required>
                            <input id="gym-name" className="input" maxLength={100} value={form.gymName} onChange={e => setField('gymName', e.target.value)} />
                        </FormField>
                        <FormField label="Owner’s name" htmlFor="gym-owner" required>
                            <input id="gym-owner" className="input" maxLength={100} value={form.ownerName} onChange={e => setField('ownerName', e.target.value)} />
                        </FormField>
                        <FormField label="Owner’s email" htmlFor="gym-email" required hint="They sign in with this. A temporary password is emailed to them.">
                            <input id="gym-email" className="input" type="email" value={form.email} onChange={e => setField('email', e.target.value)} />
                        </FormField>
                        {foundingField}
                        {errorText}
                        <FormActions>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal(null)}>Cancel</button>
                            <button type="submit" className="btn btn-primary btn-sm" disabled={!canAdd || saving}>{saving ? 'Adding...' : 'Add Gym'}</button>
                        </FormActions>
                    </form>
                )}
            </Modal>

            <Modal isOpen={modal?.type === 'edit'} onClose={() => setModal(null)} title={`Edit ${form?.name || 'Gym'}`}>
                {modal?.type === 'edit' && (
                    <form className="ui-form" onSubmit={handleEdit}>
                        <FormField label="Member limit" htmlFor="gym-limit" required hint="Going over it only shows the owner a notice. Nothing is blocked." error={limitOk ? '' : 'Enter a whole number, 1 or more'}>
                            <input id="gym-limit" className="input" type="number" min="1" max="100000" step="1" value={form.memberLimit} onChange={e => setField('memberLimit', e.target.value)} />
                        </FormField>
                        {foundingField}
                        {errorText}
                        <FormActions>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal(null)}>Cancel</button>
                            <button type="submit" className="btn btn-primary btn-sm" disabled={!limitOk || saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
                        </FormActions>
                    </form>
                )}
            </Modal>

            <Modal isOpen={modal?.type === 'added'} onClose={() => setModal(null)} title="Gym Added">
                {modal?.type === 'added' && (
                    <div className="ui-form">
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                            {form.emailSent
                                ? `${form.gymName} is ready. The temporary password was emailed to ${form.email}.`
                                : `${form.gymName} is ready, but the email could not be sent (${form.emailError || 'unknown reason'}). Share these details with the owner yourself.`}
                        </p>
                        <div className="plan-summary">
                            <div className="plan-summary-row"><span>Email</span><strong>{form.email}</strong></div>
                            <div className="plan-summary-row"><span>Temporary password</span><strong className="font-mono">{form.tempPassword}</strong></div>
                        </div>
                        <FormActions>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { navigator.clipboard?.writeText(credentials); setCopied(true) }}>
                                {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy Details</>}
                            </button>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal(null)}>Done</button>
                        </FormActions>
                    </div>
                )}
            </Modal>
        </div>
    )
}
