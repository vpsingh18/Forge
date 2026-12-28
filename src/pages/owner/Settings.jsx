import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { useTheme } from '../../hooks/useTheme'
import { DEFAULT_GYM_SETTINGS } from '../../utils/helpers'
import { Save, CheckCircle2, Plus, Trash2 } from 'lucide-react'
import ChangePasswordCard from '../../components/ChangePasswordCard'
import BillingCard from './BillingCard'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, FormField, FormGrid, Select } from '../../components/ui'

export default function Settings() {
    const { user, updateUserProfile } = useAuth()
    const { state, dispatch } = useApp()
    const { setThemePref } = useTheme()
    const current = state.settings || DEFAULT_GYM_SETTINGS

    const [draft, setDraft] = useState(null)
    const [savedToast, setSavedToast] = useState(false)

    const active = draft ?? {
        gymName: current.gymName || user?.gymName || DEFAULT_GYM_SETTINGS.gymName,
        currency: current.currency || DEFAULT_GYM_SETTINGS.currency,
        logoUrl: current.logoUrl || '',
        theme: current.theme || 'dark',
        gstRegistered: Boolean(current.gstRegistered),
        gstRate: current.gstRate ?? '',
        pricesIncludeGst: current.pricesIncludeGst ?? true,
        tiers: (Array.isArray(current.tiers) && current.tiers.length ? current.tiers : DEFAULT_GYM_SETTINGS.tiers).map(t => ({
            ...t,
            duration: t.duration ?? '30',
            membershipType: t.membershipType || (/\bpt\b|personal/i.test(t.name || '') ? 'pt' : 'regular'),
        })),
    }
    const { gymName, currency, logoUrl, theme, gstRegistered, gstRate, pricesIncludeGst, tiers } = active
    const gstError = gstRegistered && !(Number(gstRate) > 0 && Number(gstRate) < 100) ? 'Enter your GST rate' : ''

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
        if (gstError) return
        const payload = { gymName, currency, logoUrl, theme, gstRegistered, gstRate, pricesIncludeGst, tiers }
        const themeChanged = theme !== (current.theme || 'dark')
        const saved = dispatch({ type: 'SAVE_SETTINGS', payload })
        updateUserProfile({ gymName })
        // keep the edits on screen until the save is confirmed, so a failed save can be retried
        saved.then(ok => {
            if (!ok) return
            // a new gym theme replaces the owner's own top bar choice, so they see what they just set
            if (themeChanged) setThemePref('')
            // edits made while the save was in flight stay
            setDraft(current => (current === draft ? null : current))
            setSavedToast(true)
            setTimeout(() => setSavedToast(false), 2500)
        })
    }

    const updateTier = (index, changes) => {
        const newTiers = [...tiers]
        newTiers[index] = { ...newTiers[index], ...changes }
        setTiers(newTiers)
    }
    const sectionTitle = text => <span style={{ color: 'var(--accent)' }}>{text}</span>

    return (
        <PageContainer>
            <PageHeader
                title="SYSTEM"
                accentTitle="SETTINGS"
                subtitle="Configure your gym's core details"
                actions={
                    <>
                        {savedToast && (
                            <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <CheckCircle2 size={14} /> Saved
                            </span>
                        )}
                        <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={!!gstError}>
                            <Save size={16} /> Save Changes
                        </button>
                    </>
                }
            />

            {/* display: contents keeps the cards as direct children of the page for uniform spacing */}
            <form onSubmit={handleSave} style={{ display: 'contents' }}>
                <Card title={sectionTitle('General Details')}>
                    <div className="ui-form">
                        <FormGrid cols={2}>
                            <FormField label="Gym Name" htmlFor="settings-gym-name">
                                <input id="settings-gym-name" className="input" value={gymName} onChange={e => setGymName(e.target.value)} />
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
                        <FormField label="Gym Logo URL" htmlFor="settings-logo">
                            <input
                                id="settings-logo"
                                className="input"
                                placeholder="https://example.com/logo.png"
                                value={logoUrl}
                                onChange={e => setLogoUrl(e.target.value)}
                            />
                        </FormField>
                    </div>
                </Card>

                <Card title={sectionTitle('Membership Tiers')}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                        {tiers.map((tier, index) => (
                            <div key={tier.id} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', padding: 'var(--space-3)', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                                <FormGrid cols={3} style={{ alignItems: 'end' }}>
                                    <FormField label="Tier Name">
                                        <input className="input" value={tier.name} onChange={e => updateTier(index, { name: e.target.value })} />
                                    </FormField>
                                    <FormField label="Price">
                                        <input className="input" type="number" min="0" value={tier.price} onChange={e => updateTier(index, { price: e.target.value })} />
                                    </FormField>
                                    <FormGrid cols={2} style={{ gap: 'var(--space-2)' }}>
                                        <FormField label="Duration (Days)">
                                            <input className="input" type="number" min="1" value={tier.duration ?? '30'} onChange={e => updateTier(index, { duration: e.target.value })} />
                                        </FormField>
                                        <FormField label="Access Type">
                                            <Select value={tier.membershipType || 'regular'} onChange={e => updateTier(index, { membershipType: e.target.value })}>
                                                <option value="regular">Regular</option>
                                                <option value="pt">PT</option>
                                            </Select>
                                        </FormField>
                                    </FormGrid>
                                </FormGrid>
                                <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'end' }}>
                                    <FormField label="Features (comma separated)" style={{ flex: 1 }}>
                                        <input className="input" value={tier.features} onChange={e => updateTier(index, { features: e.target.value })} />
                                    </FormField>
                                    <button
                                        type="button"
                                        className="btn btn-secondary"
                                        style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}
                                        onClick={() => handleRemoveTier(tier.id)}
                                        disabled={tiers.length <= 1}
                                        title="Remove tier"
                                        aria-label="Remove tier"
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
                </Card>

                <Card title={sectionTitle('GST')} subtitle="Used only for the GST report. It doesn’t change what members pay.">
                    <div className="ui-form">
                        <label style={{ display: 'flex', gap: 'var(--space-2)', fontSize: 'var(--text-sm)' }}>
                            <input type="checkbox" checked={gstRegistered} onChange={e => updateDraft({ gstRegistered: e.target.checked })} />
                            My gym is registered for GST
                        </label>
                        {gstRegistered && (
                            <FormGrid cols={2}>
                                <FormField label="GST Rate (%)" htmlFor="settings-gst-rate" required error={gstRate === '' ? '' : gstError} hint="Ask your accountant which rate applies to your gym">
                                    <input id="settings-gst-rate" className="input" type="number" min="0.01" max="99" step="0.01" value={gstRate} onChange={e => updateDraft({ gstRate: e.target.value })} />
                                </FormField>
                                <FormField label="The Amounts I Record">
                                    <Select value={pricesIncludeGst ? 'yes' : 'no'} onChange={e => updateDraft({ pricesIncludeGst: e.target.value === 'yes' })}>
                                        <option value="yes">Include GST</option>
                                        <option value="no">Don’t include GST (added on top)</option>
                                    </Select>
                                </FormField>
                            </FormGrid>
                        )}
                    </div>
                </Card>

                <Card title={sectionTitle('Appearance')}>
                    <FormField label="Default Theme" style={{ maxWidth: 280 }}>
                        <Select value={theme} onChange={e => setTheme(e.target.value)}>
                            <option value="dark">Dark Mode (Default)</option>
                            <option value="light">Light Mode</option>
                        </Select>
                    </FormField>
                </Card>
            </form>

            <BillingCard title={sectionTitle('Billing')} gymName={current.gymName || user?.gymName} />

            <ChangePasswordCard />
        </PageContainer>
    )
}
