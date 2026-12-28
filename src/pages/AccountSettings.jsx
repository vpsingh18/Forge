import { useAuth } from '../context/AuthContext'
import { useTheme } from '../hooks/useTheme'
import PageContainer from '../layouts/PageContainer'
import { PageHeader, Card, FormField, Select } from '../components/ui'
import ChangePasswordCard from '../components/ChangePasswordCard'

/* Personal settings for trainers, members and the Forge admin. Gym-wide settings stay on the owner Settings page. */
export default function AccountSettings() {
    const { user } = useAuth()
    const { themePref, setThemePref } = useTheme()

    return (
        <PageContainer>
            <PageHeader title="My" accentTitle="Settings" subtitle="Personal preferences and account security" />

            <Card title={<span style={{ color: 'var(--accent)' }}>Appearance</span>}>
                <FormField label="Theme" htmlFor="account-theme" hint="Saved on this device only." style={{ maxWidth: 280 }}>
                    <Select id="account-theme" value={themePref} onChange={e => setThemePref(e.target.value, document.getElementById('account-theme'))}>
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
