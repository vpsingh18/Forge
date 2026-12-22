import { useEffect, useState } from 'react'
import { CreditCard } from 'lucide-react'
import { Card } from '../../components/ui'
import { isSupabaseConfigured } from '../../lib/supabase'
import { fetchGymBilling, startGymSubscription } from '../../services/supabaseService'

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js'
// Shown on the buttons; what is charged comes from the Razorpay plans, so change both together
const PRICES = { yearly: '₹11,000', monthly: '₹999' }
// Razorpay statuses that mean the gym already has a live subscription
const LIVE_STATUSES = ['authenticated', 'active', 'pending', 'halted']

function loadCheckout() {
    if (window.Razorpay) return Promise.resolve()
    return new Promise((resolve, reject) => {
        const script = document.createElement('script')
        script.src = CHECKOUT_SRC
        script.onload = resolve
        script.onerror = () => reject(new Error('Could not load Razorpay Checkout.'))
        document.body.appendChild(script)
    })
}

const formatDate = iso => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export default function BillingCard({ title, gymName }) {
    const [billing, setBilling] = useState(null)
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState('')

    // Clock comparisons happen here, not during render (render must not read the clock)
    const refresh = () => fetchGymBilling().then(b => setBilling(b && {
        ...b,
        graceOver: Boolean(b.grace_until) && new Date(b.grace_until).getTime() <= Date.now(),
        trialOver: new Date(b.trial_ends_at).getTime() <= Date.now(),
    }))

    useEffect(() => {
        if (isSupabaseConfigured) refresh()
    }, [])

    if (!isSupabaseConfigured) return null

    const subscribe = async interval => {
        setBusy(true)
        setMessage('')
        try {
            const { subscriptionId, keyId } = await startGymSubscription(interval)
            await loadCheckout()
            const checkout = new window.Razorpay({
                key: keyId,
                subscription_id: subscriptionId,
                name: 'Forge',
                description: `${gymName || 'Gym'} — ${interval} plan`,
                handler: () => {
                    setMessage('Payment received. Your subscription will show as active within a minute.')
                    setTimeout(refresh, 5000)
                },
                modal: { ondismiss: () => setBusy(false) },
            })
            checkout.open()
        } catch (err) {
            setMessage(err.message)
            setBusy(false)
        }
    }

    const live = billing && LIVE_STATUSES.includes(billing.billing_status)
    const graceUntil = billing?.grace_until

    // Mirrors public.gym_is_active() for display only; the database enforces it
    let status
    if (!billing) status = 'Loading billing details…'
    else if (billing.billing_exempt) status = 'This gym is exempt from billing.'
    else if (live && billing.graceOver && billing.trialOver) status = 'Payment failed. The gym is read-only until a payment succeeds.'
    else if (live && graceUntil && !billing.graceOver) status = `Payment failed. Razorpay will retry; the gym becomes read-only on ${formatDate(graceUntil)} unless a payment succeeds.`
    else if (live) status = `Subscribed — billed ${billing.billing_interval}.`
    else if (!billing.trialOver) status = `Free trial — subscribe before ${formatDate(billing.trial_ends_at)} to keep making changes.`
    else status = 'Your free trial has ended. The gym is read-only until you subscribe.'

    return (
        <Card title={title}>
            <p style={{ margin: 0 }}>{status}</p>
            {message && <p style={{ margin: 'var(--space-3) 0 0', color: 'var(--text-secondary)' }}>{message}</p>}
            {billing && !live && !billing.billing_exempt && (
                <>
                    <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-4)', flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => subscribe('yearly')}>
                            <CreditCard size={14} /> Subscribe yearly · {PRICES.yearly}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => subscribe('monthly')}>
                            <CreditCard size={14} /> Subscribe monthly · {PRICES.monthly}
                        </button>
                    </div>
                    <p style={{ margin: 'var(--space-3) 0 0', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                        This is the Starter plan. The Growth plan is coming soon.
                    </p>
                </>
            )}
        </Card>
    )
}
