import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { provisionMemberAccount } from '../../services/supabaseService'
import { formatDate, daysUntil, getInitials, generateUuid, computeMemberStatus, getMembershipPlansFromSettings, resolveMemberPlan, formatCurrency, getMemberDues } from '../../utils/helpers'
import { Search, Plus, Pencil, Trash2, RefreshCw, UserCheck, Star, Users, Copy, Check, Mail, FileText } from 'lucide-react'
import Modal from '../../components/Modal'
import './Members.css'

/* ── Factory: always produces a fresh default with today's date ── */
function freshMember() {
    return {
        name: '', email: '', phone: '', age: '', dob: '',
        goal: 'General Fitness', membershipType: 'regular', trainerId: '',
        status: 'active', joinDate: new Date().toISOString().split('T')[0],
        expiryDate: '', amountPaid: '', planId: '', discount: '', paymentMethod: 'UPI',
        streak: 0, totalWorkouts: 0, weight: '', height: '',
        points: 0, badges: [], avatar: null
    }
}

const GOALS = ['Muscle Gain', 'Weight Loss', 'Strength', 'General Fitness', 'Flexibility', 'Stamina', 'Toning']

function addDays(dateStr, days) {
    const d = new Date(dateStr)
    d.setDate(d.getDate() + days)
    return d.toISOString().split('T')[0]
}

/* ── Convert member record to form-friendly strings ── */
function memberToForm(member) {
    return {
        ...member,
        age: String(member.age || ''),
        weight: String(member.weight || ''),
        height: String(member.height || ''),
        amountPaid: member.amountPaid != null ? String(member.amountPaid) : '',
        discount: member.discount != null ? String(member.discount) : '',
        dob: member.dob || '',
        planId: member.planId || '',
        trainerId: member.trainerId || '',
        paymentMethod: member.paymentMethod || 'UPI',
    }
}

/* ── Modal config derived from mode ── */
const MODAL_CONFIG = {
    add: {
        title: step => step === 1 ? 'Add Member — Personal Details' : 'Add Member — Select Plan',
        saveLabel: 'Add Member',
        showSteps: true,
    },
    edit: {
        title: step => step === 1 ? 'Edit Member — Personal Details' : 'Edit Member — Plan Details',
        saveLabel: 'Save Changes',
        showSteps: true,
    },
    renew: {
        title: () => 'Renew Membership — Select Plan',
        saveLabel: 'Renew Membership',
        showSteps: false,
    },
}

export default function Members() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const [searchParams, setSearchParams] = useSearchParams()
    const search = searchParams.get('q') || ''
    const setSearch = (val) => setSearchParams(val ? { q: val } : {}, { replace: true })
    const [filter, setFilter] = useState('all')
    const [deleteConfirm, setDeleteConfirm] = useState(null)

    // ── Modal state machine ──
    // mode: null | 'add' | 'edit' | 'renew'
    const [mode, setMode] = useState(null)
    const [step, setStep] = useState(1)
    const [form, setForm] = useState(freshMember)
    const [assignTarget, setAssignTarget] = useState(null)
    const [selectedTrainerId, setSelectedTrainerId] = useState('')
    const [provisioning, setProvisioning] = useState(false)
    const [accountCreatedInfo, setAccountCreatedInfo] = useState(null)
    const [copiedCreds, setCopiedCreds] = useState(false)

    const availablePlans = getMembershipPlansFromSettings(state.settings)
    const currencySetting = state.settings?.currency

    const modalOpen = mode !== null
    const config = mode ? MODAL_CONFIG[mode] : null
    const showStep1 = (mode === 'add' || mode === 'edit') && step === 1
    const showStep2 = (mode === 'add' || mode === 'edit') ? step === 2 : mode === 'renew'

    const filtered = state.members.filter(m => {
        const assignedTrainer = m.trainerId ? state.trainers.find(t => t.id === m.trainerId) : null
        const effectiveStatus = computeMemberStatus(m.expiryDate, m.status)
        const q = search.toLowerCase()
        const matchSearch = m.name.toLowerCase().includes(q) ||
            m.email.toLowerCase().includes(q) ||
            (assignedTrainer?.name || '').toLowerCase().includes(q)
        const matchFilter = filter === 'all' || effectiveStatus === filter
        return matchSearch && matchFilter
    })

    // ── Openers ──
    const closeModal = () => setMode(null)

    const openAdd = () => {
        setMode('add')
        setStep(1)
        setForm(freshMember())
    }

    const openEdit = (member) => {
        setMode('edit')
        setStep(1)
        const formatted = memberToForm(member)
        setForm({
            ...formatted,
            status: computeMemberStatus(formatted.expiryDate, formatted.status),
        })
    }

    const openRenew = (member) => {
        const today = new Date().toISOString().split('T')[0]
        const effectiveStatus = computeMemberStatus(member.expiryDate, member.status)
        // Expiring: start the day after current expiry for continuity
        // Expired: start from today
        const renewStart = effectiveStatus === 'expiring' && member.expiryDate
            ? addDays(member.expiryDate, 1)
            : today
        const prevPlan = resolveMemberPlan(member, state.settings) || availablePlans[0]
        const expiry = prevPlan ? addDays(renewStart, prevPlan.duration) : ''

        setMode('renew')
        setStep(2)
        setForm({
            ...memberToForm(member),
            planId: prevPlan?.id || member.planId || '',
            discount: '',
            joinDate: renewStart,
            expiryDate: expiry,
            amountPaid: prevPlan ? String(prevPlan.price) : '',
            membershipType: prevPlan?.membershipType || member.membershipType || 'regular',
            status: computeMemberStatus(expiry, 'active')
        })
    }

    const openAssignTrainer = (member) => {
        setAssignTarget(member)
        setSelectedTrainerId(member.trainerId || '')
    }

    const handleSaveTrainerAssignment = () => {
        if (!assignTarget) return
        dispatch({
            type: 'UPDATE_MEMBER',
            payload: {
                id: assignTarget.id,
                trainerId: selectedTrainerId || null,
            }
        })
        setAssignTarget(null)
    }

    // ── Field handlers ──
    const handleField = (key, value) => {
        setForm(prev => {
            const next = { ...prev, [key]: value }
            if (key === 'expiryDate') {
                next.status = computeMemberStatus(value, prev.status)
            }
            return next
        })
    }

    const selectPlan = (plan) => {
        const expiry = form.joinDate ? addDays(form.joinDate, plan.duration) : ''
        const disc = Number(form.discount) || 0
        setForm(prev => ({
            ...prev,
            planId: plan.id,
            plan: plan.name,
            membershipType: plan.membershipType || prev.membershipType,
            amountPaid: String(Math.max(0, plan.price - disc)),
            expiryDate: expiry,
            status: computeMemberStatus(expiry, prev.status),
        }))
    }

    const handleDiscount = (val) => {
        const disc = Number(val) || 0
        const plan = availablePlans.find(p => String(p.id) === String(form.planId))
        // In edit on the same plan, Amount Paid is the running total paid — don't overwrite it
        const original = mode === 'edit' ? state.members.find(m => m.id === form.id) : null
        const keepPaid = original && String(original.planId || '') === String(form.planId || '')
        setForm(prev => ({
            ...prev,
            discount: val,
            amountPaid: plan && !keepPaid ? String(Math.max(0, plan.price - disc)) : prev.amountPaid
        }))
    }

    const handleJoinDateChange = (date) => {
        const selectedPlanObj = availablePlans.find(p => String(p.id) === String(form.planId))
        const nextExpiry = selectedPlanObj ? addDays(date, selectedPlanObj.duration) : form.expiryDate
        setForm(prev => ({
            ...prev,
            joinDate: date,
            expiryDate: nextExpiry,
            status: computeMemberStatus(nextExpiry, prev.status),
        }))
    }

    // ── Validation ──
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const phoneRegex = /^\+?[\d\s-]{10,}$/

    const isEmailOk = form.email.trim() !== '' && emailRegex.test(form.email)
    const isPhoneOk = form.phone.trim() === '' || phoneRegex.test(form.phone)

    const emailError = form.email && !emailRegex.test(form.email) ? 'Invalid email format' : ''
    const phoneError = form.phone && !phoneRegex.test(form.phone) ? 'Invalid phone format' : ''

    const canProceedStep1 = form.name.trim() && isEmailOk && isPhoneOk
    const canSavePlan = form.planId && form.joinDate

    // ── Save ──
    const handleSave = async () => {
        const derivedStatus = computeMemberStatus(form.expiryDate, form.status)
        const payload = {
            ...form,
            status: derivedStatus,
            age: Number(form.age) || 0,
            weight: Number(form.weight) || 0,
            height: Number(form.height) || 0,
            amountPaid: Number(form.amountPaid) || 0,
            discount: Number(form.discount) || 0,
            trainerId: form.trainerId || null
        }

        if (mode === 'add') {
            if (!canProceedStep1 || !canSavePlan) return
            setProvisioning(true)
            const newMemberId = generateUuid()
            const chosenPlan = availablePlans.find(p => String(p.id) === String(payload.planId))
            dispatch({ type: 'ADD_MEMBER', payload: { ...payload, id: newMemberId } })
            if (payload.amountPaid > 0) {
                dispatch({
                    type: 'ADD_PAYMENT',
                    payload: {
                        id: generateUuid(),
                        memberId: newMemberId,
                        memberName: payload.name,
                        memberEmail: payload.email,
                        planId: payload.planId,
                        planName: chosenPlan?.name || payload.plan || 'Membership',
                        membershipType: payload.membershipType || 'regular',
                        amount: payload.amountPaid,
                        discount: payload.discount || 0,
                        method: payload.paymentMethod || 'UPI',
                        receipt: `REC-${newMemberId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`,
                        date: payload.joinDate || new Date().toISOString().split('T')[0],
                    },
                })
            }
            const gymName = state.settings?.gymName || user?.gymName || 'Forge Fitness Hub'
            const result = await provisionMemberAccount({
                email: payload.email,
                name: payload.name,
                gymName,
                gymId: user?.gymId || null,
            })
            setProvisioning(false)
            closeModal()
            setCopiedCreds(false)
            setAccountCreatedInfo({
                name: payload.name,
                gymName,
                ...result,
            })
            return
        } else if (mode === 'edit') {
            if (!canProceedStep1) return
            const original = state.members.find(m => m.id === payload.id)
            const planChanged = String(original?.planId || '') !== String(payload.planId || '')
            // New tier → payment for the full entered amount; same tier → the increase is an installment
            const payAmount = planChanged ? payload.amountPaid : payload.amountPaid - (Number(original?.amountPaid) || 0)
            dispatch({ type: 'UPDATE_MEMBER', payload })
            if (payAmount > 0) {
                const payId = generateUuid()
                const chosenPlan = availablePlans.find(p => String(p.id) === String(payload.planId))
                dispatch({
                    type: 'ADD_PAYMENT',
                    payload: {
                        id: payId,
                        memberId: payload.id,
                        memberName: payload.name,
                        memberEmail: payload.email,
                        planId: payload.planId,
                        planName: chosenPlan?.name || payload.plan || 'Membership',
                        membershipType: payload.membershipType || 'regular',
                        amount: payAmount,
                        discount: planChanged ? (payload.discount || 0) : 0,
                        method: payload.paymentMethod || 'UPI',
                        receipt: `REC-${payId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`,
                        date: new Date().toISOString().split('T')[0],
                    },
                })
            }
        } else if (mode === 'renew') {
            if (!canSavePlan) return
            const chosenPlan = availablePlans.find(p => String(p.id) === String(payload.planId))
            dispatch({ type: 'UPDATE_MEMBER', payload })
            if (payload.amountPaid > 0) {
                const payId = generateUuid()
                dispatch({
                    type: 'ADD_PAYMENT',
                    payload: {
                        id: payId,
                        memberId: payload.id,
                        memberName: payload.name,
                        memberEmail: payload.email,
                        planId: payload.planId,
                        planName: chosenPlan?.name || payload.plan || 'Renewal',
                        membershipType: payload.membershipType || 'regular',
                        amount: payload.amountPaid,
                        discount: payload.discount || 0,
                        method: payload.paymentMethod || 'UPI',
                        receipt: `REC-${payId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`,
                        date: new Date().toISOString().split('T')[0],
                    },
                })
            }
        }
        closeModal()
    }

    const handleDelete = (id) => {
        dispatch({ type: 'DELETE_MEMBER', payload: id })
        setDeleteConfirm(null)
    }

    // Combined invoice for a fully paid plan: the member's latest payments that make up amountPaid
    const handleDownloadPlanInvoice = (member) => {
        const plan = resolveMemberPlan(member, state.settings)
        const { total, paid } = getMemberDues(member, state.settings)
        const history = (state.payments || [])
            .filter(p => p.memberId === member.id)
            .sort((a, b) => new Date(b.date) - new Date(a.date))
        const lines = []
        let sum = 0
        for (const p of history) {
            if (sum >= paid) break
            lines.push(p)
            sum += Number(p.amount) || 0
        }
        if (lines.length === 0) {
            lines.push({ date: member.joinDate, method: member.paymentMethod || 'UPI', amount: paid, receipt: '—' })
        }
        lines.reverse()
        const invoiceNo = `INV-${String(member.id).replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}-${lines.length}`
        const gymName = state.settings?.gymName || user?.gymName || 'Forge Fitness Hub'
        const rows = lines.map((p, i) => `
      <tr>
        <td>Installment ${i + 1}</td>
        <td>${p.receipt || '—'}</td>
        <td>${p.date ? formatDate(p.date) : '—'}</td>
        <td>${p.method || 'UPI'}</td>
        <td>${formatCurrency(p.amount, currencySetting)}</td>
      </tr>`).join('')
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Invoice ${invoiceNo}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 680px; margin: 40px auto; padding: 32px; color: #111827; border: 1px solid #e5e7eb; border-radius: 12px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #f59e0b; padding-bottom: 16px; margin-bottom: 24px; }
  .brand { font-size: 22px; font-weight: 800; letter-spacing: 0.08em; }
  .meta { text-align: right; font-size: 13px; color: #6b7280; }
  table { width: 100%; border-collapse: collapse; margin: 20px 0; }
  th, td { text-align: left; padding: 12px 8px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; }
  .total { font-size: 20px; font-weight: 800; color: #d97706; text-align: right; margin-top: 16px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${gymName}</div>
      <div style="font-size:12px;color:#6b7280;margin-top:4px;">Membership Invoice — Paid in Full</div>
    </div>
    <div class="meta">
      <div><strong>Invoice:</strong> ${invoiceNo}</div>
      <div><strong>Date:</strong> ${formatDate(new Date().toISOString().split('T')[0])}</div>
    </div>
  </div>
  <div><strong>Billed To:</strong> ${member.name}${member.email ? ` (${member.email})` : ''}</div>
  <div style="margin-top:6px;"><strong>Plan:</strong> ${plan?.name || member.plan || 'Membership'} · ${member.joinDate ? formatDate(member.joinDate) : '—'} to ${member.expiryDate ? formatDate(member.expiryDate) : '—'}</div>
  <table>
    <thead><tr><th>Description</th><th>Receipt</th><th>Date</th><th>Method</th><th>Amount</th></tr></thead>
    <tbody>${rows}
    </tbody>
  </table>
  <div style="text-align:right;font-size:14px;color:#6b7280;">Plan Amount: ${formatCurrency(total, currencySetting)}${Number(member.discount) ? ` (after ${formatCurrency(member.discount, currencySetting)} discount)` : ''}</div>
  <div class="total">Total Paid: ${formatCurrency(paid, currencySetting)}</div>
</body>
</html>`
        const blob = new Blob([html], { type: 'text/html;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `invoice-${invoiceNo}.html`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
    }

    const selectedPlan = availablePlans.find(p => String(p.id) === String(form.planId)) || resolveMemberPlan(form, state.settings)

    return (
        <div className="animate-fade-in-up">
            <div className="page-header">
                <div>
                    <h1 className="members-title">MEMBERS</h1>
                    <p className="od-sub">Manage memberships and member details</p>
                </div>
                <div className="page-header-actions">
                    <button className="btn btn-primary btn-sm" onClick={openAdd} id="add-member-btn">
                        <Plus size={16} /> Add Member
                    </button>
                </div>
            </div>

            <div className="members-toolbar card-flat" style={{ marginBottom: 'var(--space-6)' }}>
                <div className="members-search">
                    <Search size={16} />
                    <input
                        className="input"
                        placeholder="Search by member, email, or trainer..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        id="members-search"
                    />
                </div>
                <div className="members-filters">
                    {['all', 'active', 'expiring', 'expired'].map(f => (
                        <button
                            key={f}
                            className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setFilter(f)}
                        >
                            {f.charAt(0).toUpperCase() + f.slice(1)}
                        </button>
                    ))}
                </div>
            </div>

            <div className="members-grid">
                {filtered.map(member => {
                    const days = daysUntil(member.expiryDate)
                    const effectiveStatus = computeMemberStatus(member.expiryDate, member.status)
                    const plan = resolveMemberPlan(member, state.settings)
                    const dues = getMemberDues(member, state.settings)
                    const assignedTrainer = member.trainerId
                        ? state.trainers.find(t => t.id === member.trainerId)
                        : null
                    return (
                        <div className="card member-card" key={member.id}>
                            <div className="member-card-header">
                                <div className="member-avatar">{getInitials(member.name)}</div>
                                <div style={{ flex: 1 }}>
                                    <h3 className="member-name">{member.name}</h3>
                                    <p className="member-email">{member.email}</p>
                                </div>
                                <span className={`tag ${effectiveStatus === 'active' ? 'tag-success' : effectiveStatus === 'expiring' ? 'tag-warning' : 'tag-danger'}`}>
                                    {effectiveStatus}
                                </span>
                            </div>

                            <div className="member-meta">
                                <div className="member-meta-item">
                                    <span className="meta-label">Type</span>
                                    <span className={`tag ${member.membershipType === 'pt' ? 'tag-info' : 'tag-warning'}`}>
                                        {member.membershipType === 'pt' ? 'PT Member' : 'Regular'}
                                    </span>
                                </div>
                                <div className="member-meta-item">
                                    <span className="meta-label">Goal</span>
                                    <span className="meta-value">{member.goal}</span>
                                </div>
                                <div className="member-meta-item">
                                    <span className="meta-label">Plan</span>
                                    <span className="meta-value">{plan?.name || member.plan || '—'}</span>
                                </div>
                                <div className="member-meta-item">
                                    <span className="meta-label">Paid</span>
                                    <span className="meta-value font-mono">{formatCurrency(member.amountPaid || 0, currencySetting)}</span>
                                </div>
                                <div className="member-meta-item">
                                    <span className="meta-label">Pending</span>
                                    <span className={`meta-value font-mono ${dues.pending > 0 ? 'text-warning' : ''}`}>{formatCurrency(dues.pending, currencySetting)}</span>
                                </div>
                            </div>

                            <div className="member-trainer-row">
                                <div className="member-trainer-info">
                                    <span className="meta-label">Trainer</span>
                                    <span className={`meta-value ${!assignedTrainer ? 'text-muted-inline' : ''}`}>
                                        {assignedTrainer ? `${assignedTrainer.name}` : 'Unassigned'}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm member-trainer-btn"
                                    onClick={() => openAssignTrainer(member)}
                                >
                                    <UserCheck size={13} />
                                    {assignedTrainer ? 'Change' : 'Assign'}
                                </button>
                            </div>

                            <div className="member-expiry">
                                <span className="meta-label">Expires: {member.expiryDate ? formatDate(member.expiryDate) : '—'}</span>
                                <span className={days < 0 ? 'text-danger' : days <= 30 ? 'text-warning' : ''}>
                                    {member.expiryDate ? (days < 0 ? `Expired ${Math.abs(days)}d ago` : `${days} days left`) : '—'}
                                </span>
                            </div>

                            <div className="member-actions">
                                {(effectiveStatus === 'expiring' || effectiveStatus === 'expired') && (
                                    <button className="btn btn-ghost btn-sm" onClick={() => openRenew(member)} title="Renew">
                                        <RefreshCw size={14} /> Renew
                                    </button>
                                )}
                                {dues.pending === 0 && dues.paid > 0 && (
                                    <button className="btn btn-ghost btn-sm" onClick={() => handleDownloadPlanInvoice(member)} title="Download Invoice">
                                        <FileText size={14} /> Invoice
                                    </button>
                                )}
                                <button className="btn btn-ghost btn-sm" onClick={() => openEdit(member)} title="Edit">
                                    <Pencil size={14} /> Edit
                                </button>
                                <button className="btn btn-ghost btn-sm btn-danger-text" onClick={() => setDeleteConfirm(member)} title="Delete">
                                    <Trash2 size={14} /> Delete
                                </button>
                            </div>
                        </div>
                    )
                })}
            </div>

            {
                filtered.length === 0 && (
                    <div className="empty-state">
                        <p>No members match your search.</p>
                    </div>
                )
            }

            {/* ──── Modal ──── */}
            <Modal isOpen={modalOpen} onClose={closeModal} title={config?.title(step)}>
                <div className="crud-form">
                    {/* Step Indicator — for 'add' and 'edit' modes */}
                    {config?.showSteps && (
                        <div className="step-indicator">
                            <button
                                type="button"
                                className={`step-dot ${step === 1 ? 'step-active' : ''}`}
                                onClick={() => setStep(1)}
                                title="Personal Details"
                                style={{ cursor: 'pointer', background: step === 1 ? 'var(--accent)' : 'transparent' }}
                            >
                                1
                            </button>
                            <div className="step-line" />
                            <button
                                type="button"
                                className={`step-dot ${step === 2 ? 'step-active' : ''}`}
                                onClick={() => {
                                    if (mode === 'edit' || canProceedStep1) setStep(2)
                                }}
                                title="Membership Plan"
                                style={{ cursor: mode === 'edit' || canProceedStep1 ? 'pointer' : 'not-allowed', background: step === 2 ? 'var(--accent)' : 'transparent' }}
                            >
                                2
                            </button>
                            <span className="step-label">{step === 1 ? 'Personal Details' : 'Membership Plan'}</span>
                        </div>
                    )}

                    {/* ─── Personal Details (add step 1, edit) ─── */}
                    {showStep1 && (
                        <>
                            <div className="crud-row">
                                <label className="crud-label">Full Name *</label>
                                <input className="input" value={form.name} onChange={e => handleField('name', e.target.value)} placeholder="Arjun Mehta" />
                            </div>
                            <div className="crud-row-2">
                                <div className="crud-row" style={{ display: 'flex', flexDirection: 'column' }}>
                                    <label className="crud-label">Email *</label>
                                    <input className={`input ${emailError ? 'input-error' : ''}`} type="email" value={form.email} onChange={e => handleField('email', e.target.value)} placeholder="arjun@email.com" style={emailError ? { borderColor: 'var(--danger)' } : {}} />
                                    {emailError && <span style={{ color: 'var(--danger)', fontSize: 11, marginTop: 4 }}>{emailError}</span>}
                                </div>
                                <div className="crud-row" style={{ display: 'flex', flexDirection: 'column' }}>
                                    <label className="crud-label">Phone</label>
                                    <input className={`input ${phoneError ? 'input-error' : ''}`} value={form.phone} onChange={e => handleField('phone', e.target.value)} placeholder="+91 98765 43210" style={phoneError ? { borderColor: 'var(--danger)' } : {}} />
                                    {phoneError && <span style={{ color: 'var(--danger)', fontSize: 11, marginTop: 4 }}>{phoneError}</span>}
                                </div>
                            </div>
                            <div className="crud-row-2">
                                <div className="crud-row">
                                    <label className="crud-label">Age</label>
                                    <input className="input" type="number" value={form.age} onChange={e => handleField('age', e.target.value)} placeholder="28" />
                                </div>
                                <div className="crud-row">
                                    <label className="crud-label">Date of Birth</label>
                                    <input className="input" type="date" value={form.dob} onChange={e => handleField('dob', e.target.value)} />
                                </div>
                            </div>
                            <div className="crud-row-2">
                                <div className="crud-row">
                                    <label className="crud-label">Goal</label>
                                    <select className="input" value={form.goal} onChange={e => handleField('goal', e.target.value)}>
                                        {GOALS.map(g => <option key={g} value={g}>{g}</option>)}
                                    </select>
                                </div>
                                <div className="crud-row">
                                    <label className="crud-label">Membership Type</label>
                                    <select className="input" value={form.membershipType} onChange={e => handleField('membershipType', e.target.value)}>
                                        <option value="regular">Regular</option>
                                        <option value="pt">PT (Personal Training)</option>
                                    </select>
                                </div>
                            </div>
                            <div className="crud-row">
                                <label className="crud-label">Assign Trainer</label>
                                <select className="input" value={form.trainerId || ''} onChange={e => handleField('trainerId', e.target.value || null)}>
                                    <option value="">— Unassigned —</option>
                                    {state.trainers.map(t => (
                                        <option key={t.id} value={t.id}>
                                            {t.name} ({t.specialization} · {t.clientCount || 0} clients)
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </>
                    )}

                    {/* ─── Plan Selection (add step 2, renew) ─── */}
                    {showStep2 && (
                        <>
                            <div className="crud-row">
                                <label className="crud-label">Select Plan Tier *</label>
                                <div className="plan-grid">
                                    {availablePlans.map(plan => (
                                        <div
                                            key={plan.id}
                                            className={`plan-card ${String(form.planId) === String(plan.id) ? 'plan-card-selected' : ''}`}
                                            onClick={() => selectPlan(plan)}
                                        >
                                            <div className="plan-name">{plan.name}</div>
                                            <div className="plan-price">{formatCurrency(plan.price, currencySetting)}</div>
                                            <div className="plan-duration">
                                                {plan.duration} days · {plan.membershipType === 'pt' ? 'PT' : 'Regular'}
                                            </div>
                                            {plan.features && (
                                                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>{plan.features}</div>
                                            )}
                                            {String(form.planId) === String(plan.id) && <div className="plan-check">✓</div>}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="crud-row-2">
                                <div className="crud-row">
                                    <label className="crud-label">Joining Date *</label>
                                    <input className="input" type="date" value={form.joinDate} onChange={e => handleJoinDateChange(e.target.value)} />
                                </div>
                                <div className="crud-row">
                                    <label className="crud-label">Expiry Date</label>
                                    <input
                                        className="input"
                                        type="date"
                                        value={form.expiryDate}
                                        readOnly={mode !== 'edit'}
                                        onChange={e => mode === 'edit' && handleField('expiryDate', e.target.value)}
                                        style={mode !== 'edit' ? { opacity: 0.7 } : undefined}
                                    />
                                </div>
                            </div>

                            <div className="crud-row-3">
                                <div className="crud-row">
                                    <label className="crud-label">Discount</label>
                                    <input className="input" type="number" value={form.discount} onChange={e => handleDiscount(e.target.value)} placeholder="0" />
                                </div>
                                <div className="crud-row">
                                    <label className="crud-label">Amount Paid</label>
                                    <input className="input" type="number" value={form.amountPaid} onChange={e => handleField('amountPaid', e.target.value)} />
                                </div>
                                <div className="crud-row">
                                    <label className="crud-label">Payment Method</label>
                                    <select className="input" value={form.paymentMethod || 'UPI'} onChange={e => handleField('paymentMethod', e.target.value)}>
                                        <option value="UPI">UPI</option>
                                        <option value="Card">Card</option>
                                        <option value="Cash">Cash</option>
                                        <option value="Bank Transfer">Bank Transfer</option>
                                    </select>
                                </div>
                                <div className="crud-row">
                                    <label className="crud-label">Status (Auto)</label>
                                    <input
                                        className="input"
                                        value={computeMemberStatus(form.expiryDate, form.status)}
                                        readOnly
                                        style={{ opacity: 0.8, textTransform: 'capitalize' }}
                                    />
                                </div>
                            </div>

                            {/* Summary */}
                            {selectedPlan && (
                                <div className="plan-summary">
                                    <div className="plan-summary-row">
                                        <span>Plan</span><strong>{selectedPlan.name}</strong>
                                    </div>
                                    <div className="plan-summary-row">
                                        <span>Duration</span><strong>{selectedPlan.duration} days</strong>
                                    </div>
                                    <div className="plan-summary-row">
                                        <span>Price</span><strong>{formatCurrency(selectedPlan.price, currencySetting)}</strong>
                                    </div>
                                    {Number(form.discount) > 0 && (
                                        <div className="plan-summary-row">
                                            <span>Discount</span><strong style={{ color: 'var(--success)' }}>−{formatCurrency(Number(form.discount), currencySetting)}</strong>
                                        </div>
                                    )}
                                    <div className="plan-summary-row" style={{ fontWeight: 800 }}>
                                        <span style={{ color: 'var(--text-primary)' }}>Final Amount</span><strong style={{ color: 'var(--accent)', fontSize: 'var(--text-base)' }}>{formatCurrency(Number(form.amountPaid), currencySetting)}</strong>
                                    </div>
                                    {form.expiryDate && (
                                        <div className="plan-summary-row">
                                            <span>Expires</span><strong>{formatDate(form.expiryDate)}</strong>
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}

                    {/* ─── Action Buttons ─── */}
                    <div className="crud-actions">
                        {(mode === 'add' || mode === 'edit') && step === 2 && (
                            <button className="btn btn-ghost" onClick={() => setStep(1)}>← Back</button>
                        )}
                        <div style={{ flex: 1 }} />
                        <button className="btn btn-secondary" onClick={closeModal} disabled={provisioning}>Cancel</button>

                        {mode === 'add' && step === 1 && (
                            <button className="btn btn-primary" onClick={() => setStep(2)} disabled={!canProceedStep1}>
                                Next →
                            </button>
                        )}
                        {mode === 'edit' && step === 1 && (
                            <button className="btn btn-secondary" onClick={() => setStep(2)} disabled={!canProceedStep1}>
                                Plan Details →
                            </button>
                        )}
                        {mode === 'edit' && (
                            <button className="btn btn-primary" onClick={handleSave} disabled={!canProceedStep1}>
                                {config.saveLabel}
                            </button>
                        )}
                        {(mode === 'add' && step === 2 || mode === 'renew') && (
                            <button className="btn btn-primary" onClick={handleSave} disabled={!canSavePlan || provisioning}>
                                {provisioning ? 'Creating Account...' : config.saveLabel}
                            </button>
                        )}
                    </div>
                </div>
            </Modal>

            {/* Assign / Modify Trainer Modal */}
            <Modal
                isOpen={!!assignTarget}
                onClose={() => setAssignTarget(null)}
                title={assignTarget ? `Assign Trainer — ${assignTarget.name}` : 'Assign Trainer'}
            >
                <div className="crud-form">
                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                        Select a trainer to assign or modify for <strong style={{ color: 'var(--text-primary)' }}>{assignTarget?.name}</strong>.
                    </p>

                    <div className="trainer-select-list">
                        <button
                            type="button"
                            className={`trainer-select-card ${selectedTrainerId === '' ? 'selected' : ''}`}
                            onClick={() => setSelectedTrainerId('')}
                        >
                            <div className="trainer-select-avatar trainer-select-unassigned">—</div>
                            <div style={{ flex: 1, textAlign: 'left' }}>
                                <div className="trainer-select-name">Unassigned</div>
                                <div className="trainer-select-sub">Remove current trainer assignment</div>
                            </div>
                            {selectedTrainerId === '' && <span className="tag tag-warning">Selected</span>}
                        </button>

                        {state.trainers.map(t => {
                            const isSelected = selectedTrainerId === t.id
                            return (
                                <button
                                    type="button"
                                    key={t.id}
                                    className={`trainer-select-card ${isSelected ? 'selected' : ''}`}
                                    onClick={() => setSelectedTrainerId(t.id)}
                                >
                                    <div className="trainer-select-avatar">{getInitials(t.name)}</div>
                                    <div style={{ flex: 1, textAlign: 'left' }}>
                                        <div className="trainer-select-name">
                                            {t.name}
                                            {t.status !== 'active' && (
                                                <span className="tag tag-warning" style={{ marginLeft: 8, fontSize: 10 }}>Inactive</span>
                                            )}
                                        </div>
                                        <div className="trainer-select-sub">
                                            {t.specialization} · <Star size={11} style={{ display: 'inline', verticalAlign: 'middle' }} /> {t.rating || '—'} · <Users size={11} style={{ display: 'inline', verticalAlign: 'middle' }} /> {t.clientCount || 0} clients
                                        </div>
                                    </div>
                                    {isSelected && <span className="tag tag-success">Selected</span>}
                                </button>
                            )
                        })}

                        {state.trainers.length === 0 && (
                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', padding: 'var(--space-2) 0' }}>
                                No trainers available. Add a trainer in the Trainers tab first.
                            </p>
                        )}
                    </div>

                    <div className="crud-actions">
                        <button type="button" className="btn btn-secondary" onClick={() => setAssignTarget(null)}>Cancel</button>
                        <button type="button" className="btn btn-primary" onClick={handleSaveTrainerAssignment}>
                            Save Trainer
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Member Account Provisioned Modal */}
            <Modal
                isOpen={!!accountCreatedInfo}
                onClose={() => setAccountCreatedInfo(null)}
                title="Member Account Created"
            >
                {accountCreatedInfo && (() => {
                    const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : ''
                    const credText = `Welcome to ${accountCreatedInfo.gymName}!\nLogin URL: ${loginUrl}\nEmail: ${accountCreatedInfo.email}\nTemporary Password: ${accountCreatedInfo.tempPassword}\nNote: You will be asked to reset your password immediately after signing in.`
                    const mailtoHref = `mailto:${encodeURIComponent(accountCreatedInfo.email)}?subject=${encodeURIComponent(`Your ${accountCreatedInfo.gymName} Forge Login Credentials`)}&body=${encodeURIComponent(credText)}`

                    return (
                        <div className="crud-form">
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                                <strong style={{ color: 'var(--text-primary)' }}>{accountCreatedInfo.name}</strong> has been added and their Forge login account has been created with a temporary password.
                            </p>

                            {accountCreatedInfo.emailSent ? (
                                <div className="tag tag-success" style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', justifyContent: 'flex-start' }}>
                                    ✓ Temporary password email sent to {accountCreatedInfo.email}
                                </div>
                            ) : (
                                <div className="tag tag-warning" style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', justifyContent: 'flex-start', whiteSpace: 'normal', textTransform: 'none', lineHeight: 1.4 }}>
                                    {accountCreatedInfo.warning || 'Share or send these temporary login credentials to the member.'}
                                </div>
                            )}

                            <div className="plan-summary">
                                <div className="plan-summary-row">
                                    <span>Email</span>
                                    <strong>{accountCreatedInfo.email}</strong>
                                </div>
                                <div className="plan-summary-row">
                                    <span>Temporary Password</span>
                                    <strong style={{ color: 'var(--accent)' }}>{accountCreatedInfo.tempPassword}</strong>
                                </div>
                                <div className="plan-summary-row">
                                    <span>First Login Policy</span>
                                    <strong>Immediate password reset required</strong>
                                </div>
                            </div>

                            <div className="crud-actions">
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        navigator.clipboard?.writeText(credText)
                                        setCopiedCreds(true)
                                        setTimeout(() => setCopiedCreds(false), 2000)
                                    }}
                                >
                                    {copiedCreds ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy Credentials</>}
                                </button>
                                {!accountCreatedInfo.emailSent && (
                                    <a href={mailtoHref} className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
                                        <Mail size={14} /> Send Email
                                    </a>
                                )}
                                <button type="button" className="btn btn-primary btn-sm" onClick={() => setAccountCreatedInfo(null)}>
                                    Done
                                </button>
                            </div>
                        </div>
                    )
                })()}
            </Modal>

            {/* Delete Confirmation Modal */}
            <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Delete Member">
                <div className="crud-form">
                    <p style={{ marginBottom: 'var(--space-4)', color: 'var(--text-secondary)' }}>
                        Are you sure you want to remove <strong style={{ color: 'var(--text-primary)' }}>{deleteConfirm?.name}</strong> from the members list? This action cannot be undone.
                    </p>
                    <div className="crud-actions">
                        <button className="btn btn-secondary" onClick={() => setDeleteConfirm(null)}>Cancel</button>
                        <button className="btn btn-danger" onClick={() => handleDelete(deleteConfirm.id)}>Delete Member</button>
                    </div>
                </div>
            </Modal>
        </div >
    )
}
