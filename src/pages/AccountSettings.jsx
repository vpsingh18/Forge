import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'
import { getUserThemePref, setUserThemePref } from '../utils/helpers'
import PageContainer from '../layouts/PageContainer'
import { PageHeader, Card, FormField, Select } from '../components/ui'
import ChangePasswordCard from '../components/ChangePasswordCard'

/* Personal settings for trainers, members and the Forge admin. Gym-wide settings stay on the owner Settings page. */
export default function AccountSettings() {
    const { user } = useAuth()
    const { state } = useApp()
    const [themePref, setThemePref] = useState(() => getUserThemePref(user?.id))

    const handleTheme = (value) => {
        setThemePref(value)
        setUserThemePref(user?.id, value)
        document.documentElement.setAttribute('data-theme', value || state.settings?.theme || 'dark')
    }

    return (
        <PageContainer>
            <PageHeader title="My" accentTitle="Settings" subtitle="Personal preferences and account security" />

            <Card title={<span style={{ color: 'var(--accent)' }}>Appearance</span>}>
                <FormField label="Theme" hint="Saved on this device only." style={{ maxWidth: 280 }}>
                    <Select value={themePref} onChange={e => handleTheme(e.target.value)}>
                        <option value="">{user?.role === 'admin' ? 'Default' : 'Gym default'}</option>
                        <option value="dark">Dark</option>
                        <option value="light">Light</option>
                    </Select>
                </FormField>
            </Card>

            <ChangePasswordCard />
        </PageContainer>
    )
}
