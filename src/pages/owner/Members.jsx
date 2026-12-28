import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { provisionMemberAccount, changeAccountEmail } from '../../services/supabaseService'
import { useEmailInUse } from '../../hooks/useEmailInUse'
import { ageFromDob, isMinor, formatDate, daysUntil, getInitials, generateUuid, computeMemberStatus, getMembershipPlansFromSettings, resolveMemberPlan, getMemberPendingAmount, formatCurrency, EXPIRING_WINDOW_DAYS, classifyRenewal, todayISO, toISODate, parseLocalDate, rankBySearch, downloadCsv } from '../../utils/helpers'
import { MEMBER_GOALS } from '../../utils/leads'
import { Plus, Pencil, Trash2, RefreshCw, UserCheck, Star, Users, Copy, Check, Mail, Wallet, Download, ShieldCheck } from 'lucide-react'
import Modal from '../../components/Modal'
import { PageHeader, Select, Avatar, DateInput, FormActions, FormField } from '../../components/ui'
import PageContainer from '../../layouts/PageContainer'
import './Members.css'

/* ── Factory: always produces a fresh default with today's date ── */
function freshMember() {
    return {
        name: '', email: '', phone: '', age: '', dob: '', gender: '',
        goal: 'General Fitness', membershipType: 'regular', trainerId: '',
        status: 'active', joinDate: todayISO(), originalJoinDate: '',
        expiryDate: '', amountPaid: '', planId: '', discount: '',
        streak: 0, totalWorkouts: 0, weight: '', height: '',
        points: 0, badges: [], avatar: null
    }
}

const GENDERS = ['Male', 'Female', 'Others', 'Prefer not to Say']

function addDays(dateStr, days) {
    const d = parseLocalDate(dateStr)
    d.setDate(d.getDate() + days)
    return toISODate(d)
}

/* ── Percent of plan price → discount amount string, rounded to 2 decimals ── */
function pctToAmount(price, pct) {
    if (pct === '' || !(Number(price) > 0)) return ''
    return String(Math.round(Number(price) * Number(pct)) / 100)
}
console.assert(pctToAmount(1999, '10') === '199.9' && pctToAmount(1000, '') === '' && pctToAmount(undefined, '5') === '', 'pctToAmount')

/* ── A payment is always stamped with the moment it is recorded, independent of joinDate ── */
const PAYMENT_METHODS = ['Cash', 'UPI', 'Card']
// discount: what was taken off this plan period, recorded once, on its first payment
function makePayment(memberId, memberName, amount, method, discount = 0) {
    return { id: generateUuid(), memberId, memberName, amount, method, discount, paidAt: new Date().toISOString() }
}

/* ── Convert member record to form-friendly strings ── */
function memberToForm(member) {
    return {
        ...member,
        age: member.dob ? String(ageFromDob(member.dob)) : String(member.age || ''),
        weight: String(member.weight || ''),
        height: String(member.height || ''),
        amountPaid: member.amountPaid != null ? String(member.amountPaid) : '',
        discount: member.discount != null ? String(member.discount) : '',
        dob: member.dob || '',
        gender: member.gender || '',
        planId: member.planId || '',
        trainerId: member.trainerId || ''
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
    const [filter, setFilter] = useState(searchParams.get('show') === 'consent' ? 'consent' : 'all')
    const [consentTarget, setConsentTarget] = useState(null) // member under 18 whose parent's consent is being recorded
    const [consentForm, setConsentForm] = useState(null)
    const [deleteConfirm, setDeleteConfirm] = useState(null)

    // Coming from Leads → Convert: open Add Member pre-filled, and link the lead once the member is saved
    const location = useLocation()
    const navigate = useNavigate()
    const convertLead = location.state?.convertLead
    const [convertLeadId, setConvertLeadId] = useState(convertLead?.id || null)
    useEffect(() => {
        // Forget the lead in the browser history, so going back or reloading doesn't reopen the form
        if (convertLead) navigate(location.pathname, { replace: true })
    }, [convertLead, navigate, location.pathname])

    // ── Modal state machine ──
    // mode: null | 'add' | 'edit' | 'renew'
    const [mode, setMode] = useState(convertLead ? 'add' : null)
    const [step, setStep] = useState(1)
    const [form, setForm] = useState(() => ({
        ...freshMember(),
        ...(convertLead ? {
            name: convertLead.name, phone: convertLead.phone, email: convertLead.email || '',
            goal: convertLead.goal || 'General Fitness', trainerId: convertLead.trialTrainerId || '',
        } : {}),
    }))
    const [assignTarget, setAssignTarget] = useState(null)
    const [selectedTrainerId, setSelectedTrainerId] = useState('')
    const [provisioning, setProvisioning] = useState(false)
    const [accountCreatedInfo, setAccountCreatedInfo] = useState(null)
    const [emailSaving, setEmailSaving] = useState(false)
    const [emailSaveError, setEmailSaveError] = useState('')
    const [emailNotice, setEmailNotice] = useState(null)
    const [copiedCreds, setCopiedCreds] = useState(false)
    const [paymentTarget, setPaymentTarget] = useState(null)
    const [paymentAmount, setPaymentAmount] = useState('')
    const [paymentMethod, setPaymentMethod] = useState('Cash')
    // discount is always stored as an amount; percent is an input convenience converted against the plan price
    const [discountMode, setDiscountMode] = useState('amount')
    const [discountPct, setDiscountPct] = useState('')

    const availablePlans = getMembershipPlansFromSettings(state.settings)
    const currencySetting = state.settings?.currency
    const selectedPlan = availablePlans.find(p => String(p.id) === String(form.planId)) || resolveMemberPlan(form, state.settings)
    // Editing keeps the price the member agreed to; joining, renewing or switching plan takes today's price
    const editing = mode === 'edit' ? state.members.find(m => m.id === form.id) : null
    const keepsPlan = planId => Boolean(editing) && String(editing.planId || '') === String(planId || '')
    const priceOf = plan => (keepsPlan(plan?.id) ? editing.planPrice : null) ?? (plan ? Number(plan.price) || 0 : null)
    const planPrice = priceOf(selectedPlan)

    const modalOpen = mode !== null
    const config = mode ? MODAL_CONFIG[mode] : null
    const showStep1 = (mode === 'add' || mode === 'edit') && step === 1
    const showStep2 = (mode === 'add' || mode === 'edit') ? step === 2 : mode === 'renew'

    const parentConsentOf = m => state.parentalConsents.find(c => c.memberId === m.id)
    const needsConsent = m => isMinor(m.dob) && !parentConsentOf(m)

    // Name matches first, then email, then the assigned trainer's name
    const filtered = rankBySearch(
        state.members.filter(m => filter === 'all' || (filter === 'consent' ? needsConsent(m) : computeMemberStatus(m.expiryDate, m.status) === filter)),
        m => [m.name, m.email, m.trainerId ? state.trainers.find(t => t.id === m.trainerId)?.name : ''],
        search,
    )

    // ── Openers ──
    const closeModal = () => {
        setMode(null)
        setConvertLeadId(null)
        setDiscountMode('amount')
        setDiscountPct('')
    }

    const openAdd = () => {
        setMode('add')
        setStep(1)
        setPaymentMethod('Cash')
        setForm(freshMember())
    }

    const openEdit = (member) => {
        setEmailSaveError('')
        setMode('edit')
        setStep(1)
        const formatted = memberToForm(member)
        setForm({
            ...formatted,
            status: computeMemberStatus(formatted.expiryDate, formatted.status),
        })
    }

    const openRenew = (member) => {
        const today = todayISO()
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
        setPaymentMethod('Cash')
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

    const openRecordPayment = (member) => {
        setPaymentTarget(member)
        setPaymentAmount('')
        setPaymentMethod('Cash')
    }

    const handleRecordPayment = () => {
        const amount = Number(paymentAmount)
        if (!paymentTarget || !(amount > 0)) return
        // The current plan period began with the last renewal, or with the first payment if there was none
        const periodStart = Math.max(0, ...state.renewals.filter(r => r.memberId === paymentTarget.id).map(r => Date.parse(r.renewedAt)))
        const discountRecorded = state.payments.some(p => p.memberId === paymentTarget.id && p.discount > 0 && Date.parse(p.paidAt) >= periodStart)
        dispatch({
            type: 'UPDATE_MEMBER',
            payload: { id: paymentTarget.id, amountPaid: (paymentTarget.amountPaid || 0) + amount },
            payment: makePayment(paymentTarget.id, paymentTarget.name, amount, paymentMethod, discountRecorded ? 0 : Number(paymentTarget.discount) || 0),
        })
        setPaymentTarget(null)
    }

    // ── Parent's consent (members under 18) ──
    const openConsent = (member) => {
        setConsentTarget(member)
        setConsentForm({ parentName: '', parentPhone: '', photosAllowed: false, signed: false })
    }
    const recordedConsent = consentTarget && parentConsentOf(consentTarget)
    const parentDigits = (consentForm?.parentPhone || '').replace(/\D/g, '').length
    const consentPhoneOk = parentDigits >= 7 && parentDigits <= 15
    const canSaveConsent = consentForm && consentForm.parentName.trim() && consentPhoneOk && consentForm.signed
    const handleSaveConsent = (e) => {
        e.preventDefault()
        if (!canSaveConsent) return
        dispatch({
            type: 'ADD_PARENTAL_CONSENT',
            payload: { memberId: consentTarget.id, parentName: consentForm.parentName.trim(), parentPhone: consentForm.parentPhone.trim(), photosAllowed: consentForm.photosAllowed },
        })
        setConsentTarget(null)
    }
    const handleWithdrawConsent = () => {
        dispatch({ type: 'DELETE_PARENTAL_CONSENT', payload: consentTarget.id })
        setConsentTarget(null)
    }

    // ── Field handlers ──
    const handleField = (key, value) => {
        if (key === 'email') setEmailSaveError('')
        setForm(prev => {
            const next = { ...prev, [key]: value }
            if (key === 'expiryDate') {
                next.status = computeMemberStatus(value, prev.status)
            }
            if (key === 'dob') {
                next.age = value && value <= new Date().toLocaleDateString('en-CA') ? String(ageFromDob(value)) : ''
            }
            return next
        })
    }

    const selectPlan = (plan) => {
        const expiry = form.joinDate ? addDays(form.joinDate, plan.duration) : ''
        const discount = discountMode === 'percent' ? pctToAmount(priceOf(plan), discountPct) : form.discount
        const disc = Number(discount) || 0
        setForm(prev => ({
            ...prev,
            discount,
            planId: plan.id,
            plan: plan.name,
            membershipType: plan.membershipType || prev.membershipType,
            // in edit, amountPaid is the read-only payment total; only add/renew set a new payment amount
            amountPaid: mode === 'edit' ? prev.amountPaid : String(Math.max(0, plan.price - disc)),
            expiryDate: expiry,
            status: computeMemberStatus(expiry, prev.status),
        }))
    }

    const handleDiscount = (val) => {
        const disc = Number(val) || 0
        const plan = availablePlans.find(p => String(p.id) === String(form.planId))
        setForm(prev => ({
            ...prev,
            discount: val,
            amountPaid: plan && mode !== 'edit' ? String(Math.max(0, plan.price - disc)) : prev.amountPaid
        }))
    }

    const handleDiscountPct = (val) => {
        setDiscountPct(val)
        handleDiscount(pctToAmount(planPrice, val))
    }

    const handleDiscountMode = (nextMode) => {
        setDiscountMode(nextMode)
        const price = planPrice || 0
        if (nextMode === 'percent') {
            setDiscountPct(form.discount !== '' && price > 0 ? String(Math.round((Number(form.discount) / price) * 10000) / 100) : '')
        }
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

    const normalizedEmail = form.email.trim().toLowerCase()
    const sameEmail = (e) => (e || '').trim().toLowerCase() === normalizedEmail
    const originalEmail = mode === 'edit' ? (state.members.find(m => m.id === form.id)?.email || '') : ''
    // Check only a new address: a member keeps their own email while editing
    const emailChanged = (mode === 'add' || mode === 'edit') && normalizedEmail !== '' && !sameEmail(originalEmail)
    const isDuplicateEmail = emailChanged && state.members.some(m => sameEmail(m.email))
    const usedByOtherRole = emailChanged && (sameEmail(user?.email) || state.trainers.some(t => sameEmail(t.email)))
    const emailInUse = useEmailInUse(form.email, emailChanged)
    const isEmailTaken = !isDuplicateEmail && (usedByOtherRole || emailInUse.taken)
    const isEmailOk = form.email.trim() !== '' && emailRegex.test(form.email) && !isDuplicateEmail && !isEmailTaken && !emailInUse.pending
    const isPhoneOk = form.phone.trim() === '' || phoneRegex.test(form.phone)

    const emailError = form.email && !emailRegex.test(form.email) ? 'Invalid email format'
        : isDuplicateEmail ? 'A member with this email already exists'
        : isEmailTaken ? 'This email is already used by another Forge account' : emailSaveError
    const phoneError = form.phone && !phoneRegex.test(form.phone) ? 'Invalid phone format' : ''

    const isNonNegative = (v) => String(v ?? '') === '' || Number(v) >= 0
    const today = new Date().toLocaleDateString('en-CA') // local YYYY-MM-DD
    const ageError = isNonNegative(form.age) ? '' : 'Age cannot be negative'
    const dobError = form.dob && form.dob > today ? 'Date of birth cannot be in the future' : ''
    const originalJoinError = form.originalJoinDate && form.originalJoinDate > today ? 'Cannot be in the future' : ''
    const isDobOk = mode !== 'add' || form.dob !== '' // required for new members; older records may lack one
    const discountError = discountMode === 'percent'
        ? (discountPct === '' || (Number(discountPct) >= 0 && Number(discountPct) <= 100) ? '' : 'Discount must be between 0% and 100%')
        : (form.discount === '' || (Number(form.discount) >= 0 && (planPrice == null || Number(form.discount) <= planPrice))
            ? ''
            : planPrice == null ? 'Discount cannot be negative' : `Discount must be between 0 and ${formatCurrency(planPrice, currencySetting)}`)
    const amountError = isNonNegative(form.amountPaid) ? '' : 'Amount cannot be negative'

    const canProceedStep1 = form.name.trim() && isEmailOk && isPhoneOk && !ageError && !dobError && isDobOk
    const canSavePlan = form.planId && form.joinDate && !discountError && !amountError && !originalJoinError

    // What the owner should know after an email change (login updated? were both addresses notified?)
    const describeEmailChange = (newEmail, result) => !result.loginChanged
        ? `Email changed to ${newEmail}.`
        : `Login email changed to ${newEmail}. The password stays the same. ` + (result.emailsSent === 2
            ? 'Both the old and the new address were sent a notice.'
            : `The notice emails could not all be sent${result.emailError ? ` (${result.emailError})` : ''}, so please let the member know.`)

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
            planPrice: keepsPlan(form.planId) ? editing.planPrice : planPrice,
            trainerId: form.trainerId || null
        }

        const existing = state.members.find(m => m.id === form.id)

        if (mode === 'add') {
            if (!canProceedStep1 || !canSavePlan) return
            setProvisioning(true)
            const id = generateUuid()
            const saved = await dispatch({
                type: 'ADD_MEMBER',
                payload: { ...payload, id, createdAt: new Date().toISOString() },
                payment: payload.amountPaid > 0 ? makePayment(id, payload.name, payload.amountPaid, paymentMethod, payload.discount) : undefined,
            })
            // Not stored: no login for someone who isn't on the list. The form stays open to try again
            if (!saved) { setProvisioning(false); return }
            // Only once the member is stored: the lead refers to it
            if (convertLeadId) dispatch({
                type: 'UPDATE_LEAD',
                payload: { id: convertLeadId, status: 'converted', convertedMemberId: id, convertedAt: new Date().toISOString(), nextFollowUp: '' },
            })
            const gymName = state.settings?.gymName || user?.gymName || 'Forge Fitness Hub'
            const result = await provisionMemberAccount({
                email: payload.email,
                name: payload.name,
                gymName,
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
            if (!canProceedStep1 || discountError || originalJoinError) return
            // The email is their login: change it on the server everywhere first, so login and record never disagree
            let emailResult = null
            if (emailChanged) {
                setEmailSaving(true)
                emailResult = await changeAccountEmail({
                    kind: 'member', id: form.id, oldEmail: originalEmail, newEmail: payload.email,
                    gymName: state.settings?.gymName || user?.gymName,
                })
                setEmailSaving(false)
                if (!emailResult.ok) { setEmailSaveError(emailResult.error); return }
            }
            // payments are only added via Add / Renew / Record Payment, never by editing the total
            dispatch({ type: 'UPDATE_MEMBER', payload: { ...payload, email: emailChanged ? normalizedEmail : payload.email, amountPaid: existing?.amountPaid || 0 } })
            if (emailResult) setEmailNotice(describeEmailChange(normalizedEmail, emailResult))
        } else if (mode === 'renew') {
            if (!canSavePlan) return
            const amount = payload.amountPaid
            // Record the renewal against the expiry it replaces (none if the member had no expiry yet)
            const prevPlan = resolveMemberPlan(existing, state.settings)
            const renewal = existing?.expiryDate ? {
                id: generateUuid(),
                memberId: payload.id,
                previousExpiry: existing.expiryDate,
                newExpiry: payload.expiryDate,
                previousPlanId: prevPlan?.id || existing.planId || '',
                newPlanId: payload.planId || '',
                ...classifyRenewal(existing.expiryDate, todayISO(), prevPlan?.price, selectedPlan?.price),
                renewedAt: new Date().toISOString(),
            } : undefined
            dispatch({
                type: 'UPDATE_MEMBER',
                payload: { ...payload, amountPaid: (existing?.amountPaid || 0) + amount },
                payment: amount > 0 ? makePayment(payload.id, payload.name, amount, paymentMethod, payload.discount) : undefined,
                renewal,
            })
        }
        closeModal()
    }

    // Exports the members currently shown. Headers match the Data Migration import aliases, so the file can be re-imported.
    const handleExport = () => downloadCsv(
        `forge-members-${todayISO()}.csv`,
        ['Name', 'Email', 'Phone', 'Age', 'Date of Birth', 'Gender', 'Weight (kg)', 'Height (cm)', 'Goal', 'Membership Type', 'Plan', 'Trainer', 'Status', 'Original Join Date', 'Join Date', 'Expiry Date', 'Amount Paid', 'Amount Pending', 'Discount', 'Total Workouts'],
        filtered.map(m => [
            m.name, m.email, m.phone, m.dob ? ageFromDob(m.dob) : m.age || '', m.dob, m.gender, m.weight, m.height || '', m.goal,
            m.membershipType, resolveMemberPlan(m, state.settings)?.name, state.trainers.find(t => t.id === m.trainerId)?.name,
            computeMemberStatus(m.expiryDate, m.status), m.originalJoinDate, m.joinDate, m.expiryDate,
            m.amountPaid, getMemberPendingAmount(m, state.payments, state.settings), m.discount,
            m.totalWorkouts,
        ]),
    )

    const handleDelete = (id) => {
        dispatch({ type: 'DELETE_MEMBER', payload: id })
        setDeleteConfirm(null)
    }

    return (
        <PageContainer>
            <PageHeader
                title="Members"
                accentTitle="Directory"
                subtitle="Manage memberships and member details"
                actions={
                    <>
                    <input
                        className="input input-sm"
                        style={{ width: 200 }}
                        placeholder="Search member, email, trainer..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                    />
                    <Select size="sm" style={{ width: 150 }} value={filter} onChange={e => setFilter(e.target.value)}>
                        {['all', 'active', 'expiring', 'expired'].map(f => <option key={f} value={f}>{f.charAt(0).toUpperCase() + f.slice(1)}</option>)}
                        <option value="consent">Needs parent consent</option>
                    </Select>
                    <button className="btn btn-secondary btn-sm" onClick={handleExport} disabled={filtered.length === 0} title="Export the members shown">
                        <Download size={16} /> Export CSV
                    </button>
                    <button className="btn btn-primary btn-sm" onClick={openAdd} id="add-member-btn">
                        <Plus size={16} /> Add Member
                    </button>
                    </>
                }
            />

            <div className="card-grid">
                {filtered.map(member => {
                    const days = daysUntil(member.expiryDate)
                    const effectiveStatus = computeMemberStatus(member.expiryDate, member.status)
                    const plan = resolveMemberPlan(member, state.settings)
                    const pending = getMemberPendingAmount(member, state.payments, state.settings)
                    const assignedTrainer = member.trainerId
                        ? state.trainers.find(t => t.id === member.trainerId)
                        : null
                    return (
                        <div className="card member-card" key={member.id}>
                            <div className="member-card-header">
                                <Avatar name={member.name} size="md" />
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
                                    <span className={`meta-value font-mono ${pending > 0 ? 'text-danger' : ''}`}>{formatCurrency(pending, currencySetting)}</span>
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
                                <span className={days < 0 ? 'text-danger' : days <= EXPIRING_WINDOW_DAYS ? 'text-warning' : ''}>
                                    {member.expiryDate ? (days < 0 ? `Expired ${Math.abs(days)}d ago` : `${days} days left`) : '—'}
                                </span>
                            </div>

                            {needsConsent(member) && (
                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--warning)' }}>
                                    Under 18: can’t use the app until a parent’s consent is recorded.
                                </p>
                            )}

                            <div className="member-actions">
                                {isMinor(member.dob) && (
                                    <button className="btn btn-ghost btn-sm" onClick={() => openConsent(member)}>
                                        <ShieldCheck size={14} /> Parent Consent
                                    </button>
                                )}
                                {(effectiveStatus === 'expiring' || effectiveStatus === 'expired') && (
                                    <button className="btn btn-ghost btn-sm" onClick={() => openRenew(member)} title="Renew">
                                        <RefreshCw size={14} /> Renew
                                    </button>
                                )}
                                <button className="btn btn-ghost btn-sm" onClick={() => openRecordPayment(member)} title="Record Payment">
                                    <Wallet size={14} /> Record Payment
                                </button>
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
                        <p>{state.members.length === 0 && !search
                            ? 'No members yet. Add your first member.'
                            : 'No members match your search.'}</p>
                    </div>
                )
            }

            {/* ──── Modal ──── */}
            <Modal isOpen={modalOpen} onClose={closeModal} title={config?.title(step)} className="member-form-modal">
                <div className="ui-form">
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
                            <div className="ui-form-field">
                                <label className="ui-form-label">Full Name *</label>
                                <input className="input" value={form.name} onChange={e => handleField('name', e.target.value)} placeholder="Arjun Mehta" />
                            </div>
                            <div className="ui-form-grid ui-form-grid--2">
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Email *</label>
                                    <input className={`input ${emailError ? 'input-error' : ''}`} type="email" value={form.email} onChange={e => handleField('email', e.target.value)} placeholder="arjun@email.com" style={emailError ? { borderColor: 'var(--danger)' } : {}} />
                                    {emailError && <span className="ui-form-error">{emailError}</span>}
                                </div>
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Phone</label>
                                    <input className={`input ${phoneError ? 'input-error' : ''}`} value={form.phone} onChange={e => handleField('phone', e.target.value)} placeholder="+91 98765 43210" style={phoneError ? { borderColor: 'var(--danger)' } : {}} />
                                    {phoneError && <span className="ui-form-error">{phoneError}</span>}
                                </div>
                            </div>
                            <div className="ui-form-grid ui-form-grid--3">
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Date of Birth{mode === 'add' ? ' *' : ''}</label>
                                    <DateInput max={today} value={form.dob} onChange={e => handleField('dob', e.target.value)} style={dobError ? { borderColor: 'var(--danger)' } : {}} />
                                    {dobError && <span className="ui-form-error">{dobError}</span>}
                                </div>
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Age</label>
                                    <input className="input" value={form.age} readOnly title="Calculated from date of birth" placeholder="—" style={{ opacity: 0.7, ...(ageError ? { borderColor: 'var(--danger)' } : {}) }} />
                                    {ageError && <span className="ui-form-error">{ageError}</span>}
                                </div>
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Gender</label>
                                    <Select value={form.gender} onChange={e => handleField('gender', e.target.value)} placeholder="Select">
                                        {GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
                                    </Select>
                                </div>
                            </div>
                            <div className="ui-form-field">
                                <label className="ui-form-label">Goal</label>
                                <Select value={form.goal} onChange={e => handleField('goal', e.target.value)}>
                                    {MEMBER_GOALS.map(g => <option key={g} value={g}>{g}</option>)}
                                </Select>
                            </div>
                            <div className="ui-form-field">
                                <label className="ui-form-label">Assign Trainer</label>
                                <Select value={form.trainerId || ''} onChange={e => handleField('trainerId', e.target.value || null)}>
                                    <option value="">— Unassigned —</option>
                                    {state.trainers.map(t => (
                                        <option key={t.id} value={t.id}>
                                            {t.name} ({t.specialization} · {t.clientCount || 0} members)
                                        </option>
                                    ))}
                                </Select>
                            </div>
                        </>
                    )}

                    {/* ─── Plan Selection (add step 2, renew) ─── */}
                    {showStep2 && (
                        <>
                            <div className="ui-form-field">
                                <label className="ui-form-label">Select Plan Tier *</label>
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

                            <div className="ui-form-grid ui-form-grid--2">
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Joining Date *</label>
                                    <DateInput value={form.joinDate} onChange={e => handleJoinDateChange(e.target.value)} />
                                </div>
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Member Since (if before Forge)</label>
                                    <DateInput max={today} value={form.originalJoinDate} onChange={e => handleField('originalJoinDate', e.target.value)} />
                                    {originalJoinError && <span className="ui-form-error">{originalJoinError}</span>}
                                </div>
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Expiry Date</label>
                                    <DateInput
                                        value={form.expiryDate}
                                        readOnly={mode !== 'edit'}
                                        onChange={e => mode === 'edit' && handleField('expiryDate', e.target.value)}
                                        style={mode !== 'edit' ? { opacity: 0.7 } : undefined}
                                    />
                                </div>
                            </div>

                            <div className="ui-form-grid ui-form-grid--3">
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Discount</label>
                                    <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                                        <input
                                            className="input"
                                            type="number"
                                            min="0"
                                            max={discountMode === 'percent' ? 100 : planPrice ?? undefined}
                                            value={discountMode === 'percent' ? discountPct : form.discount}
                                            onChange={e => discountMode === 'percent' ? handleDiscountPct(e.target.value) : handleDiscount(e.target.value)}
                                            disabled={discountMode === 'percent' && !planPrice}
                                            placeholder="0"
                                            style={{ flex: 1, minWidth: 0, ...(discountError ? { borderColor: 'var(--danger)' } : {}) }}
                                        />
                                        <Select value={discountMode} onChange={e => handleDiscountMode(e.target.value)} style={{ width: 90, flexShrink: 0 }}>
                                            <option value="amount">Amt</option>
                                            <option value="percent">%</option>
                                        </Select>
                                    </div>
                                    {discountError && <span className="ui-form-error">{discountError}</span>}
                                </div>
                                <div className="ui-form-field">
                                    <label className="ui-form-label">{mode === 'edit' ? 'Total Paid' : 'Amount Paid'}</label>
                                    <input
                                        className="input"
                                        type="number"
                                        min="0"
                                        value={form.amountPaid}
                                        readOnly={mode === 'edit'}
                                        onChange={e => mode !== 'edit' && handleField('amountPaid', e.target.value)}
                                        style={mode === 'edit' ? { opacity: 0.7 } : amountError ? { borderColor: 'var(--danger)' } : undefined}
                                    />
                                    {amountError && <span className="ui-form-error">{amountError}</span>}
                                </div>
                                {mode !== 'edit' && (
                                    <div className="ui-form-field">
                                        <label className="ui-form-label">Payment Method</label>
                                        <Select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
                                            {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                                        </Select>
                                    </div>
                                )}
                                <div className="ui-form-field">
                                    <label className="ui-form-label">Status (Auto)</label>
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
                                        <span>Price</span><strong>{formatCurrency(planPrice, currencySetting)}</strong>
                                    </div>
                                    {Number(form.discount) > 0 && !discountError && (
                                        <div className="plan-summary-row">
                                            <span>Discount</span><strong style={{ color: 'var(--success)' }}>−{formatCurrency(Number(form.discount), currencySetting)}</strong>
                                        </div>
                                    )}
                                    <div className="plan-summary-row" style={{ fontWeight: 800 }}>
                                        <span style={{ color: 'var(--text-primary)' }}>Final Amount</span><strong style={{ color: 'var(--accent)', fontSize: 'var(--text-base)' }}>{formatCurrency(Math.max(0, planPrice - (discountError ? 0 : Number(form.discount) || 0)), currencySetting)}</strong>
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
                    <div className="ui-form-actions ui-form-actions--end ui-form-actions--bordered">
                        {(mode === 'add' || mode === 'edit') && step === 2 && (
                            <button className="btn btn-ghost btn-sm" onClick={() => setStep(1)}>← Back</button>
                        )}
                        <div style={{ flex: 1 }} />
                        <button className="btn btn-secondary btn-sm" onClick={closeModal} disabled={provisioning}>Cancel</button>

                        {mode === 'add' && step === 1 && (
                            <button className="btn btn-primary btn-sm" onClick={() => setStep(2)} disabled={!canProceedStep1}>
                                Next →
                            </button>
                        )}
                        {mode === 'edit' && step === 1 && (
                            <button className="btn btn-secondary btn-sm" onClick={() => setStep(2)} disabled={!canProceedStep1}>
                                Plan Details →
                            </button>
                        )}
                        {mode === 'edit' && (
                            <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={!canProceedStep1 || !!discountError || !!originalJoinError || emailSaving}>
                                {emailSaving ? 'Changing email...' : config.saveLabel}
                            </button>
                        )}
                        {(mode === 'add' && step === 2 || mode === 'renew') && (
                            <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={!canSavePlan || provisioning}>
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
                <div className="ui-form">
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
                                            {t.specialization} · <Star size={11} style={{ display: 'inline', verticalAlign: 'middle' }} /> {t.rating || '—'} · <Users size={11} style={{ display: 'inline', verticalAlign: 'middle' }} /> {t.clientCount || 0} members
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

                    <div className="ui-form-actions ui-form-actions--end ui-form-actions--bordered">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAssignTarget(null)}>Cancel</button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveTrainerAssignment}>
                            Save Trainer
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Parent's Consent Modal */}
            <Modal
                isOpen={!!consentTarget}
                onClose={() => setConsentTarget(null)}
                title={consentTarget ? `Parent Consent — ${consentTarget.name}` : 'Parent Consent'}
            >
                {consentTarget && (recordedConsent ? (
                    <div className="ui-form">
                        <div className="plan-summary">
                            <div className="plan-summary-row"><span>Parent or guardian</span><strong>{recordedConsent.parentName}</strong></div>
                            <div className="plan-summary-row"><span>Phone</span><strong>{recordedConsent.parentPhone}</strong></div>
                            <div className="plan-summary-row"><span>Progress photos</span><strong>{recordedConsent.photosAllowed ? 'Allowed' : 'Not allowed'}</strong></div>
                            <div className="plan-summary-row"><span>Recorded on</span><strong>{formatDate(toISODate(new Date(recordedConsent.confirmedAt)))}</strong></div>
                        </div>
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                            To change these details, withdraw the consent and record it again. While it is withdrawn, {consentTarget.name} can’t use the app.
                        </p>
                        <FormActions>
                            <button type="button" className="btn btn-danger btn-sm" onClick={handleWithdrawConsent}>Withdraw Consent</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConsentTarget(null)}>Close</button>
                        </FormActions>
                    </div>
                ) : (
                    <form className="ui-form" onSubmit={handleSaveConsent}>
                        <FormField label="Parent or guardian’s name" htmlFor="consent-name" required>
                            <input id="consent-name" className="input" maxLength={100} value={consentForm.parentName} onChange={e => setConsentForm({ ...consentForm, parentName: e.target.value })} />
                        </FormField>
                        <FormField label="Their phone" htmlFor="consent-phone" required error={consentForm.parentPhone && !consentPhoneOk ? 'Enter a valid phone number' : ''}>
                            <input id="consent-phone" className="input" type="tel" value={consentForm.parentPhone} onChange={e => setConsentForm({ ...consentForm, parentPhone: e.target.value })} />
                        </FormField>
                        <label style={{ display: 'flex', gap: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>
                            <input type="checkbox" checked={consentForm.photosAllowed} onChange={e => setConsentForm({ ...consentForm, photosAllowed: e.target.checked })} />
                            They also agreed to progress photos (optional)
                        </label>
                        <label style={{ display: 'flex', gap: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>
                            <input type="checkbox" checked={consentForm.signed} onChange={e => setConsentForm({ ...consentForm, signed: e.target.checked })} />
                            I have their signed consent form
                        </label>
                        <FormActions>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConsentTarget(null)}>Cancel</button>
                            <button type="submit" className="btn btn-primary btn-sm" disabled={!canSaveConsent}>Save Consent</button>
                        </FormActions>
                    </form>
                ))}
            </Modal>

            {/* Record Payment Modal */}
            <Modal
                isOpen={!!paymentTarget}
                onClose={() => setPaymentTarget(null)}
                title={paymentTarget ? `Record Payment — ${paymentTarget.name}` : 'Record Payment'}
            >
                <div className="ui-form">
                    <div className="ui-form-field">
                        <label className="ui-form-label">Amount *</label>
                        <input
                            className="input"
                            type="number"
                            min="1"
                            value={paymentAmount}
                            onChange={e => setPaymentAmount(e.target.value)}
                            autoFocus
                        />
                    </div>
                    <div className="ui-form-field">
                        <label className="ui-form-label">Payment Method</label>
                        <Select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
                            {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                        </Select>
                    </div>
                    <div className="ui-form-actions ui-form-actions--end ui-form-actions--bordered">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPaymentTarget(null)}>Cancel</button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={handleRecordPayment} disabled={!(Number(paymentAmount) > 0)}>
                            Record Payment
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Member Account Provisioned Modal */}
            <Modal
                isOpen={!!accountCreatedInfo}
                onClose={() => setAccountCreatedInfo(null)}
                title={accountCreatedInfo?.created === false ? 'Login Account Not Created' : 'Member Account Created'}
            >
                {accountCreatedInfo?.created === false && (
                    <div className="ui-form">
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>{accountCreatedInfo.name}</strong> was added, but no Forge login was created for {accountCreatedInfo.email}.
                        </p>
                        <div className="tag tag-warning" style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', justifyContent: 'flex-start', whiteSpace: 'normal', textTransform: 'none', lineHeight: 1.4 }}>
                            {accountCreatedInfo.warning || 'Failed to create the member login account.'}
                        </div>
                        <div className="ui-form-actions ui-form-actions--end ui-form-actions--bordered">
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAccountCreatedInfo(null)}>
                                Done
                            </button>
                        </div>
                    </div>
                )}
                {accountCreatedInfo && accountCreatedInfo.created !== false && (() => {
                    const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : ''
                    const credText = `Welcome to ${accountCreatedInfo.gymName}!\nLogin URL: ${loginUrl}\nEmail: ${accountCreatedInfo.email}\nTemporary Password: ${accountCreatedInfo.tempPassword}\nNote: You will be asked to reset your password immediately after signing in.`
                    const mailtoHref = `mailto:${encodeURIComponent(accountCreatedInfo.email)}?subject=${encodeURIComponent(`${accountCreatedInfo.gymName} - ${accountCreatedInfo.name} - Forge Login Credentials`)}&body=${encodeURIComponent(credText)}`

                    return (
                        <div className="ui-form">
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

                            <div className="ui-form-actions ui-form-actions--end ui-form-actions--bordered">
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
                <div className="ui-form">
                    <p style={{ marginBottom: 'var(--space-4)', color: 'var(--text-secondary)' }}>
                        Are you sure you want to remove <strong style={{ color: 'var(--text-primary)' }}>{deleteConfirm?.name}</strong> from the members list? This action cannot be undone.
                    </p>
                    <div className="ui-form-actions ui-form-actions--end ui-form-actions--bordered">
                        <button className="btn btn-secondary btn-sm" onClick={() => setDeleteConfirm(null)}>Cancel</button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleDelete(deleteConfirm.id)}>Delete Member</button>
                    </div>
                </div>
            </Modal>
            {emailNotice && (
                <Modal isOpen onClose={() => setEmailNotice(null)} title="Email Changed">
                    <div className="ui-form">
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{emailNotice}</p>
                        <FormActions>
                            <button className="btn btn-primary btn-sm" onClick={() => setEmailNotice(null)}>OK</button>
                        </FormActions>
                    </div>
                </Modal>
            )}
        </PageContainer>
    )
}
