import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { DEFAULT_GYM_SETTINGS } from '../../utils/helpers'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, FormField, FormGrid, Select } from '../../components/ui'
import { Save, CheckCircle2, Plus, Trash2 } from 'lucide-react'
import './Settings.css'

export default function Settings() {
    const { user } = useAuth()
    const { state, dispatch } = useApp()
    const current = state.settings || DEFAULT_GYM_SETTINGS

    const [draft, setDraft] = useState(null)
    const [savedToast, setSavedToast] = useState(false)

    const active = draft ?? {
        gymName: current.gymName || user?.gymName || DEFAULT_GYM_SETTINGS.gymName,
        currency: current.currency || DEFAULT_GYM_SETTINGS.currency,
        logoUrl: current.logoUrl || '',
        theme: current.theme || 'dark',
        tiers: Array.isArray(current.tiers) ? current.tiers : DEFAULT_GYM_SETTINGS.tiers,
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
        dispatch({ type: 'SAVE_SETTINGS', payload })
        document.documentElement.setAttribute('data-theme', theme)
        setDraft(null)
        setSavedToast(true)
        setTimeout(() => setSavedToast(false), 2500)
    }

    return (
        <PageContainer variant="narrow">
            <PageHeader
                title="System"
                accentTitle="Settings"
                subtitle="Configure your gym's core details"
                actions={
                    <>
                        {savedToast && (
                            <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <CheckCircle2 size={14} /> Saved
                            </span>
                        )}
                        <button className="btn btn-primary btn-sm" onClick={handleSave}>
                            <Save size={16} /> Save Changes
                        </button>
                    </>
                }
            />

            <Card as="form" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                <div className="ui-form">
                    <h3 style={{ fontWeight: 700, marginBottom: 0, color: 'var(--accent)' }}>General Details</h3>
                    <FormGrid cols={2}>
                        <FormField label="Gym Name">
                            <input className="input" value={gymName} onChange={e => setGymName(e.target.value)} />
                        </FormField>
                        <FormField label="Currency">
                            <Select value={currency} onChange={e => setCurrency(e.target.value)}>
                                <option>INR (₹)</option>
                                <option>USD ($)</option>
                                <option>EUR (€)</option>
                                <option>GBP (£)</option>
                            </Select>
                        </FormField>
                    </FormGrid>
                    <FormField label="Gym Logo URL">
                        <input
                            className="input"
                            placeholder="https://example.com/logo.png"
                            value={logoUrl}
                            onChange={e => setLogoUrl(e.target.value)}
                        />
                    </FormField>
                </div>

                <div style={{ height: 1, background: 'var(--border)' }} />

                <div className="ui-form">
                    <h3 style={{ fontWeight: 700, marginBottom: 0, color: 'var(--accent)' }}>Membership Tiers</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                        {tiers.map((tier, index) => (
                            <div key={tier.id} className="settings-tier-row">
                                <FormField label="Tier Name">
                                    <input className="input" value={tier.name} onChange={e => {
                                        const newTiers = [...tiers]
                                        newTiers[index] = { ...newTiers[index], name: e.target.value }
                                        setTiers(newTiers)
                                    }} />
                                </FormField>
                                <FormField label="Monthly Price">
                                    <input className="input" type="number" value={tier.price} onChange={e => {
                                        const newTiers = [...tiers]
                                        newTiers[index] = { ...newTiers[index], price: e.target.value }
                                        setTiers(newTiers)
                                    }} />
                                </FormField>
                                <FormField label="Features (comma separated)">
                                    <input className="input" value={tier.features} onChange={e => {
                                        const newTiers = [...tiers]
                                        newTiers[index] = { ...newTiers[index], features: e.target.value }
                                        setTiers(newTiers)
                                    }} />
                                </FormField>
                                <button
                                    type="button"
                                    className="btn btn-danger-outline"
                                    style={{ padding: '0 12px' }}
                                    onClick={() => handleRemoveTier(tier.id)}
                                    disabled={tiers.length <= 1}
                                    title="Remove tier"
                                >
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        ))}
                    </div>
                    <div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={handleAddTier}>
                            <Plus size={14} /> Add Tier
                        </button>
                    </div>
                </div>

                <div style={{ height: 1, background: 'var(--border)' }} />

                <div className="ui-form">
                    <h3 style={{ fontWeight: 700, marginBottom: 0, color: 'var(--accent)' }}>Appearance</h3>
                    <FormField label="Default Theme">
                        <Select style={{ width: 220 }} value={theme} onChange={e => setTheme(e.target.value)}>
                            <option value="dark">Dark Mode (Default)</option>
                            <option value="light">Light Mode</option>
                        </Select>
                    </FormField>
                </div>
            </Card>
        </PageContainer>
    )
}
