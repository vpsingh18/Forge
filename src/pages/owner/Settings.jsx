import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { Save, CheckCircle2, Plus, Trash2 } from 'lucide-react'

const STORAGE_KEY = 'forge_settings'

function loadSettings(defaultGymName) {
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (raw) return JSON.parse(raw)
    } catch {
        // ignore storage errors
    }
    return {
        gymName: defaultGymName || 'Iron Peak Gym',
        currency: 'INR (₹)',
        logoUrl: '',
        theme: 'dark',
        tiers: [
            { id: 1, name: 'Basic', price: '1500', features: 'Access to gym equipment' },
            { id: 2, name: 'Standard', price: '2500', features: 'Equipment + Group Classes' },
            { id: 3, name: 'Premium (PT)', price: '6000', features: 'All access + Personal Trainer' }
        ]
    }
}

export default function Settings() {
    const { user } = useAuth()
    const initial = loadSettings(user?.gymName)

    const [gymName, setGymName] = useState(initial.gymName)
    const [currency, setCurrency] = useState(initial.currency)
    const [logoUrl, setLogoUrl] = useState(initial.logoUrl || '')
    const [theme, setTheme] = useState(initial.theme || 'dark')
    const [tiers, setTiers] = useState(initial.tiers)
    const [savedToast, setSavedToast] = useState(false)

    const handleAddTier = () => {
        setTiers(prev => [
            ...prev,
            { id: Date.now(), name: 'New Tier', price: '3000', features: 'Gym access' }
        ])
    }

    const handleRemoveTier = (id) => {
        if (tiers.length <= 1) return
        setTiers(prev => prev.filter(t => t.id !== id))
    }

    const handleSave = (e) => {
        e.preventDefault()
        const payload = { gymName, currency, logoUrl, theme, tiers }
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
        } catch {
            // ignore storage errors
        }
        document.documentElement.setAttribute('data-theme', theme)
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
                </div>

                <div style={{ height: 1, background: 'var(--border)' }} />

                <div>
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)', color: 'var(--accent)' }}>Membership Tiers</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                        {tiers.map((tier, index) => (
                            <div key={tier.id} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 2fr auto', gap: 12, alignItems: 'end' }}>
                                <div className="rev-fg">
                                    <label className="rev-fg-label" style={{ fontSize: 10 }}>Tier Name</label>
                                    <input className="input" value={tier.name} onChange={e => {
                                        const newTiers = [...tiers]
                                        newTiers[index] = { ...newTiers[index], name: e.target.value }
                                        setTiers(newTiers)
                                    }} />
                                </div>
                                <div className="rev-fg">
                                    <label className="rev-fg-label" style={{ fontSize: 10 }}>Monthly Price</label>
                                    <input className="input" type="number" value={tier.price} onChange={e => {
                                        const newTiers = [...tiers]
                                        newTiers[index] = { ...newTiers[index], price: e.target.value }
                                        setTiers(newTiers)
                                    }} />
                                </div>
                                <div className="rev-fg">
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
                                    style={{ padding: '8px 12px', borderColor: 'var(--danger)', color: 'var(--danger)' }}
                                    onClick={() => handleRemoveTier(tier.id)}
                                    disabled={tiers.length <= 1}
                                    title="Remove tier"
                                >
                                    <Trash2 size={14} />
                                </button>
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
