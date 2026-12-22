import { useState } from 'react'
import { useApp } from '../../context/AppContext'
import { phoneKey } from '../../utils/leads'
import { Card, FormField, FormActions } from '../../components/ui'
import Modal from '../../components/Modal'

export default function ReferFriend() {
    const { dispatch } = useApp()
    const [form, setForm] = useState(null) // null = closed
    const [sent, setSent] = useState(false)
    const valid = form?.name.trim() && phoneKey(form.phone).length >= 7

    const send = async () => {
        if (!valid) return
        if (await dispatch({ type: 'REFER_FRIEND', payload: { name: form.name.trim(), phone: form.phone.trim() } })) {
            setForm(null)
            setSent(true)
        }
    }

    return (
        <Card title="Refer a Friend" subtitle="Get 300 points when they join">
            {sent && <p role="status" style={{ fontSize: 'var(--text-sm)', color: 'var(--success)', marginBottom: 'var(--space-3)' }}>Sent to your gym. If your friend is new to them, you get 300 points when they join.</p>}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSent(false); setForm({ name: '', phone: '' }) }}>Refer a friend</button>
            <Modal isOpen={form !== null} onClose={() => setForm(null)} title="Refer a Friend">
                {form && (
                    <div className="ui-form">
                        <FormField label="Friend's name" htmlFor="refer-name" required>
                            <input id="refer-name" className="input" maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                        </FormField>
                        <FormField label="Phone" htmlFor="refer-phone" required hint="Ask your friend first: your gym will contact them">
                            <input id="refer-phone" className="input" type="tel" maxLength={20} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
                        </FormField>
                        <FormActions>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm(null)}>Cancel</button>
                            <button type="button" className="btn btn-primary btn-sm" disabled={!valid} onClick={send}>Send to my gym</button>
                        </FormActions>
                    </div>
                )}
            </Modal>
        </Card>
    )
}
