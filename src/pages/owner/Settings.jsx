import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { DEFAULT_GYM_SETTINGS } from '../../utils/helpers'
import { Save, CheckCircle2, Plus, Trash2, Copy, Check } from 'lucide-react'

export default function Settings() {
    const { user, updateUserProfile } = useAuth()
    const { state, dispatch } = useApp()
    const current = state.settings || DEFAULT_GYM_SETTINGS

    const [draft, setDraft] = useState(null)
    const [savedToast, setSavedToast] = useState(false)
    const [copiedCode, setCopiedCode] = useState(false)

    const active = draft ?? {
        gymName: current.gymName || user?.gymName || DEFAULT_GYM_SETTINGS.gymName,
        currency: current.currency || DEFAULT_GYM_SETTINGS.currency,
        logoUrl: current.logoUrl || '',
        theme: current.theme || 'dark',
        tiers: (Array.isArray(current.tiers) && current.tiers.length ? current.tiers : DEFAULT_GYM_SETTINGS.tiers).map(t => ({
            ...t,
            duration: t.duration ?? '30',
            membershipType: t.membershipType || (/\bpt\b|personal/i.test(t.name || '') ? 'pt' : 'regular'),
        })),
    }
    const { gymName, currency, logoUrl, theme, tiers } = active

    const updateDraft = (patch) => setDraft(prev => ({ ...(prev ?? active), ...patch }))
    const setGymName = (v) => updateDraft({ gymName: v })
    const setCurrency = (v) => updateDraft({ currency: v })
    const setLogoUrl = (v) => updateDraft({ logoUrl: v })
    const setTheme = (v) => updateDraft({ theme: v })
    const setTiers = (updater) => {
        setDraft(prev => {
            const base = prev ?? active
            const nextTiers = typeof updater === 'function' ? updater(base.tiers) : updater
            return { ...base, tiers: nextTiers }
        })
    }

    const handleAddTier = () => {
        setTiers(prev => [
            ...prev,
            { id: `tier-${Date.now()}`, name: 'New Tier', price: '3000', duration: '30', membershipType: 'regular', features: 'Gym access' }
        ])
    }

    const handleRemoveTier = (id) => {
        if (tiers.length <= 1) return
        setTiers(prev => prev.filter(t => t.id !== id))
    }

    const handleSave = (e) => {
        e.preventDefault()
        const payload = { gymName, currency, logoUrl, theme, tiers }
        dispatch({ type: 'SAVE_SETTINGS', payload })
        updateUserProfile({ gymName })
        document.documentElement.setAttribute('data-theme', theme)
        setDraft(null)
        setSavedToast(true)
        setTimeout(() => setSavedToast(false), 2500)
    }

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', maxWidth: 800 }}>
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>SYSTEM</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>SETTINGS</span>
                    </h1>
                    <p className="od-sub">Configure your gym's core details</p>
                </div>
                <div className="page-header-actions" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {savedToast && (
                        <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={14} /> Saved
                        </span>
                    )}
                    <button className="btn btn-primary btn-sm" onClick={handleSave}>
                        <Save size={16} /> Save Changes
                    </button>
                </div>
            </div>

            <form className="card-flat" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                <div>
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)', color: 'var(--accent)' }}>General Details</h3>
                    <div className="grid-2">
                        <div className="rev-fg">
                            <label className="rev-fg-label">Gym Name</label>
                            <input className="input" value={gymName} onChange={e => setGymName(e.target.value)} />
                        </div>
                        <div className="rev-fg">
                            <label className="rev-fg-label">Currency</label>
                            <select className="input" value={currency} onChange={e => setCurrency(e.target.value)}>
                                <option>INR (₹)</option>
                                <option>USD ($)</option>
                                <option>EUR (€)</option>
                                <option>GBP (£)</option>
                            </select>
                        </div>
                    </div>
                    <div className="rev-fg" style={{ marginTop: 'var(--space-4)' }}>
                        <label className="rev-fg-label">Gym Logo URL</label>
                        <input
                            className="input"
                            placeholder="https://example.com/logo.png"
                            value={logoUrl}
                            onChange={e => setLogoUrl(e.target.value)}
                        />
                    </div>
                    {user?.gymCode && (
                        <div className="rev-fg" style={{ marginTop: 'var(--space-4)' }}>
                            <label className="rev-fg-label">Gym Invite Code (for member self-registration)</label>
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <input className="input font-mono" value={user.gymCode} readOnly style={{ maxWidth: 220, fontWeight: 700, letterSpacing: '0.08em' }} />
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        navigator.clipboard?.writeText(user.gymCode)
                                        setCopiedCode(true)
                                        setTimeout(() => setCopiedCode(false), 2000)
                                    }}
                                >
                                    {copiedCode ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy Code</>}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                <div style={{ height: 1, background: 'var(--border)' }} />

                <div>
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)', color: 'var(--accent)' }}>Membership Tiers</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                        {tiers.map((tier, index) => (
                            <div key={tier.id} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 'var(--space-3)', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                                <div className="crud-row-3" style={{ alignItems: 'end' }}>
                                    <div className="rev-fg" style={{ marginBottom: 0 }}>
                                        <label className="rev-fg-label" style={{ fontSize: 10 }}>Tier Name</label>
                                        <input className="input" value={tier.name} onChange={e => {
                                            const newTiers = [...tiers]
                                            newTiers[index] = { ...newTiers[index], name: e.target.value }
                                            setTiers(newTiers)
                                        }} />
                                    </div>
                                    <div className="rev-fg" style={{ marginBottom: 0 }}>
                                        <label className="rev-fg-label" style={{ fontSize: 10 }}>Price</label>
                                        <input className="input" type="number" min="0" value={tier.price} onChange={e => {
                                            const newTiers = [...tiers]
                                            newTiers[index] = { ...newTiers[index], price: e.target.value }
                                            setTiers(newTiers)
                                        }} />
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                        <div className="rev-fg" style={{ marginBottom: 0 }}>
                                            <label className="rev-fg-label" style={{ fontSize: 10 }}>Duration (Days)</label>
                                            <input className="input" type="number" min="1" value={tier.duration ?? '30'} onChange={e => {
                                                const newTiers = [...tiers]
                                                newTiers[index] = { ...newTiers[index], duration: e.target.value }
                                                setTiers(newTiers)
                                            }} />
                                        </div>
                                        <div className="rev-fg" style={{ marginBottom: 0 }}>
                                            <label className="rev-fg-label" style={{ fontSize: 10 }}>Access Type</label>
                                            <select className="input" value={tier.membershipType || 'regular'} onChange={e => {
                                                const newTiers = [...tiers]
                                                newTiers[index] = { ...newTiers[index], membershipType: e.target.value }
                                                setTiers(newTiers)
                                            }}>
                                                <option value="regular">Regular</option>
                                                <option value="pt">PT</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
                                    <div className="rev-fg" style={{ flex: 1, marginBottom: 0 }}>
                                        <label className="rev-fg-label" style={{ fontSize: 10 }}>Features (comma separated)</label>
                                        <input className="input" value={tier.features} onChange={e => {
                                            const newTiers = [...tiers]
                                            newTiers[index] = { ...newTiers[index], features: e.target.value }
                                            setTiers(newTiers)
                                        }} />
                                    </div>
                                    <button
                                        type="button"
                                        className="btn btn-secondary"
                                        style={{ padding: '8px 12px', borderColor: 'var(--danger)', color: 'var(--danger)', height: 42 }}
                                        onClick={() => handleRemoveTier(tier.id)}
                                        disabled={tiers.length <= 1}
                                        title="Remove tier"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                    <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 'var(--space-3)' }} onClick={handleAddTier}>
                        <Plus size={14} /> Add Tier
                    </button>
                </div>

                <div style={{ height: 1, background: 'var(--border)' }} />

                <div>
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)', color: 'var(--accent)' }}>Appearance</h3>
                    <div className="rev-fg">
                        <label className="rev-fg-label">Default Theme</label>
                        <select className="input" style={{ width: 200 }} value={theme} onChange={e => setTheme(e.target.value)}>
                            <option value="dark">Dark Mode (Default)</option>
                            <option value="light">Light Mode</option>
                        </select>
                    </div>
                </div>
            </form>
        </div>
    )
}
