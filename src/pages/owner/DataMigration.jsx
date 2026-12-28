import { useState, useMemo, useEffect } from 'react'
import { useApp } from '../../context/AppContext'
import { useAuth } from '../../context/AuthContext'
import { fetchEmailsInUse } from '../../services/supabaseService'
import PageContainer from '../../layouts/PageContainer'
import { PageHeader, Card, DataTable, Select } from '../../components/ui'
import {
    parseImportInput,
    mapMemberRow,
    mapTrainerRow,
    mapMembershipUpdateRow,
    flagRepeatedRows,
    SAMPLE_TEMPLATES,
} from '../../utils/csvParser'
import {
    Upload,
    FileSpreadsheet,
    Download,
    CheckCircle2,
    AlertTriangle,
    XCircle,
    Database,
    Users,
    Dumbbell,
    Key,
    Sparkles,
} from 'lucide-react'

const CATEGORIES = [
    { id: 'members', label: 'Members & Plans', icon: Users, desc: 'Import member profiles, contact info, goals, and initial membership details.' },
    { id: 'trainers', label: 'Trainers', icon: Dumbbell, desc: 'Import trainer roster, specializations, certifications, and ratings.' },
    { id: 'memberships', label: 'Membership Renewals', icon: Key, desc: 'Update existing members’ plan types, expiry dates, and fees paid.' },
]

const MAX_MEMBER_ROWS = 500

export default function DataMigration() {
    const { state, dispatch } = useApp()
    const { user } = useAuth()
    const [category, setCategory] = useState('members')
    const [rawText, setRawText] = useState('')
    const [fileName, setFileName] = useState('')
    const [duplicateMode, setDuplicateMode] = useState('skip')
    const [history, setHistory] = useState([])
    const [importSuccess, setImportSuccess] = useState(null)
    const [importing, setImporting] = useState(false)
    const [importFailed, setImportFailed] = useState(false)

    const parsed = useMemo(() => parseImportInput(rawText), [rawText])

    const mappedRows = useMemo(() => {
        if (parsed.records.length === 0) return []
        if (category === 'members') {
            return parsed.records.map((r, i) => mapMemberRow(r, i, state.members, state.trainers))
        }
        if (category === 'trainers') {
            return parsed.records.map((r, i) => mapTrainerRow(r, i, state.trainers))
        }
        return parsed.records.map((r, i) => mapMembershipUpdateRow(r, i, state.members))
    }, [parsed.records, category, state.members, state.trainers])

    // Member/trainer imports: reject emails used by another Forge account (other role, other gym, or orphan login)
    const checksEmails = category === 'members' || category === 'trainers'
    const rowEmailsKey = useMemo(() => checksEmails
        ? [...new Set(mappedRows.map(r => (r.data?.email || '').trim().toLowerCase()).filter(Boolean))].join(',')
        : '', [mappedRows, checksEmails])
    const [emailsInUse, setEmailsInUse] = useState({ key: '', taken: new Set() })
    useEffect(() => {
        if (!rowEmailsKey) return
        let cancelled = false
        fetchEmailsInUse(rowEmailsKey.split(',')).then(taken => {
            if (!cancelled) setEmailsInUse({ key: rowEmailsKey, taken })
        })
        return () => { cancelled = true }
    }, [rowEmailsKey])
    const emailCheckPending = rowEmailsKey !== '' && emailsInUse.key !== rowEmailsKey

    const validatedRows = useMemo(() => {
        if (!checksEmails) return flagRepeatedRows(mappedRows)
        const norm = (e) => (e || '').trim().toLowerCase()
        // Same-role emails in this gym are duplicates (skip/update), not conflicts
        const sameRole = new Set((category === 'members' ? state.members : state.trainers).map(x => norm(x.email)))
        const otherRole = new Set([norm(user?.email), ...(category === 'members' ? state.trainers : state.members).map(x => norm(x.email))])
        return flagRepeatedRows(mappedRows.map(r => {
            const e = norm(r.data?.email)
            if (!r.valid || !e || sameRole.has(e) || !(otherRole.has(e) || emailsInUse.taken.has(e))) return r
            return { ...r, valid: false, errors: ['Email already used by another Forge account', ...(r.errors || [])] }
        }))
    }, [mappedRows, checksEmails, category, state.members, state.trainers, user?.email, emailsInUse])

    const stats = useMemo(() => {
        const valid = validatedRows.filter(r => r.valid && (!r.isDuplicate || duplicateMode === 'update')).length
        const duplicates = validatedRows.filter(r => r.isDuplicate).length
        const errors = validatedRows.filter(r => !r.valid).length
        return { total: validatedRows.length, valid, duplicates, errors }
    }, [validatedRows, duplicateMode])

    const overLimit = category === 'members' && stats.total > MAX_MEMBER_ROWS

    const handleFileUpload = (e) => {
        const file = e.target.files?.[0]
        if (!file) return
        setFileName(file.name)
        const reader = new FileReader()
        reader.onload = (ev) => {
            setRawText(String(ev.target?.result || ''))
            setImportSuccess(null)
            setImportFailed(false)
        }
        reader.readAsText(file)
    }

    const handleDownloadTemplate = () => {
        const csv = SAMPLE_TEMPLATES[category]
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `forge_${category}_template.csv`
        a.click()
        URL.revokeObjectURL(url)
    }

    const handleLoadSample = () => {
        setRawText(SAMPLE_TEMPLATES[category])
        setFileName(`sample_${category}.csv`)
        setImportSuccess(null)
        setImportFailed(false)
    }

    const handleImport = async () => {
        const eligible = validatedRows
            .filter(r => r.valid && (!r.isDuplicate || duplicateMode === 'update'))
            .map(r => r.data)

        if (eligible.length === 0 || overLimit || importing) return

        setImporting(true)
        setImportSuccess(null)
        setImportFailed(false)
        let saved
        if (category === 'members') {
            saved = await dispatch({
                type: 'BULK_IMPORT_MEMBERS',
                payload: { records: eligible, updateExisting: duplicateMode === 'update' }
            })
        } else if (category === 'trainers') {
            saved = await dispatch({
                type: 'BULK_IMPORT_TRAINERS',
                payload: { records: eligible, updateExisting: duplicateMode === 'update' }
            })
        } else {
            saved = await dispatch({
                type: 'BULK_UPDATE_MEMBERSHIPS',
                payload: { records: eligible }
            })
        }
        setImporting(false)
        if (!saved) {
            setImportFailed(true) // the data stays in the box so it can be tried again
            return
        }

        const entry = {
            id: Date.now(),
            category,
            fileName: fileName || 'Pasted Data',
            importedCount: eligible.length,
            skippedCount: stats.total - eligible.length,
            timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        }
        setHistory(prev => [entry, ...prev])
        setImportSuccess(entry)
        setRawText('')
        setFileName('')
    }

    const switchCategory = (nextCat) => {
        setCategory(nextCat)
        setRawText('')
        setFileName('')
        setImportSuccess(null)
        setImportFailed(false)
    }

    const previewColumns = useMemo(() => {
        const base = [
            {
                key: 'rowIndex',
                label: '#',
                render: row => <span className="font-mono" style={{ color: 'var(--text-muted)' }}>{row.rowIndex}</span>,
            },
            {
                key: 'name',
                label: 'Name',
                render: row => <span style={{ fontWeight: 600 }}>{row.data.name || '—'}</span>,
            },
        ]

        const middle =
            category === 'members'
                ? [
                      { key: 'email', label: 'Email / Phone', render: row => <span style={{ color: 'var(--text-secondary)' }}>{row.data.email}</span> },
                      { key: 'plan', label: 'Plan', render: row => <span className="tag tag-info">{row.data.membershipType.toUpperCase()}</span> },
                      { key: 'expiry', label: 'Expiry', render: row => <span className="font-mono">{row.data.expiryDate}</span> },
                      { key: 'amount', label: 'Amount', align: 'right', render: row => <span className="font-mono">₹{Number(row.data.amountPaid || 0).toLocaleString()}</span> },
                  ]
                : category === 'trainers'
                  ? [
                        { key: 'email', label: 'Email', render: row => <span style={{ color: 'var(--text-secondary)' }}>{row.data.email}</span> },
                        { key: 'spec', label: 'Specialization', render: row => row.data.specialization },
                        { key: 'exp', label: 'Exp', render: row => <span className="font-mono">{row.data.experience} yrs</span> },
                    ]
                  : [
                        { key: 'plan', label: 'Plan', render: row => <span className="tag tag-info">{(row.data.membershipType || 'regular').toUpperCase()}</span> },
                        { key: 'expiry', label: 'New Expiry', render: row => <span className="font-mono">{row.data.expiryDate || '—'}</span> },
                        { key: 'amount', label: 'Amount', align: 'right', render: row => <span className="font-mono">{row.data.amountPaid ? `₹${Number(row.data.amountPaid).toLocaleString()}` : '—'}</span> },
                    ]

        const statusCol = {
            key: 'status',
            label: 'Status',
            render: row => {
                if (!row.valid) {
                    return <span className="tag tag-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><XCircle size={12} /> {row.errors[0]}</span>
                }
                if (row.isDuplicate) {
                    return (
                        <span className="tag tag-warning" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <AlertTriangle size={12} /> {duplicateMode === 'update' ? 'Will Update' : 'Duplicate (Skip)'}
                        </span>
                    )
                }
                return <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><CheckCircle2 size={12} /> Ready</span>
            },
        }

        return [...base, ...middle, statusCol]
    }, [category, duplicateMode])

    return (
        <PageContainer>
            <PageHeader
                title="Data"
                accentTitle="Migration"
                subtitle="Import members, trainers, and membership records from your previous software (CSV or JSON)"
                actions={
                    <>
                        <button className="btn btn-secondary btn-sm" onClick={handleDownloadTemplate}>
                            <Download size={14} /> Download CSV Template
                        </button>
                        <button className="btn btn-secondary btn-sm" onClick={handleLoadSample}>
                            <Sparkles size={14} /> Load Sample Data
                        </button>
                    </>
                }
            />

            <div className="grid-3">
                {CATEGORIES.map(cat => {
                    const Icon = cat.icon
                    const active = category === cat.id
                    return (
                        <Card
                            as="button"
                            key={cat.id}
                            type="button"
                            onClick={() => switchCategory(cat.id)}
                            style={{
                                textAlign: 'left',
                                cursor: 'pointer',
                                border: active ? '2px solid var(--accent)' : '1px solid var(--border)',
                                background: active ? 'color-mix(in srgb, var(--accent) 8%, var(--bg-card))' : 'var(--bg-card)',
                                transition: 'all var(--transition-fast)',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                                <Icon size={18} color={active ? 'var(--accent)' : 'var(--text-secondary)'} />
                                <span style={{ fontWeight: 700, fontSize: 'var(--text-base)', color: 'var(--text-primary)' }}>{cat.label}</span>
                            </div>
                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{cat.desc}</p>
                        </Card>
                    )
                })}
            </div>

            {importFailed && (
                <Card accentPosition="left" accentColor="var(--danger)" role="alert">
                    <p style={{ fontWeight: 700 }}>The import didn&apos;t go through.</p>
                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                        Check your connection and try again. Your data is still in the box below.
                    </p>
                </Card>
            )}

            {importSuccess && (
                <Card accentPosition="left" accentColor="var(--success)" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-3)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                        <CheckCircle2 size={20} color="var(--success)" />
                        <div>
                            <p style={{ fontWeight: 700 }}>Migration Complete — {importSuccess.importedCount} {importSuccess.category} imported</p>
                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                Source: {importSuccess.fileName} · {importSuccess.skippedCount} skipped · Live across all dashboards
                            </p>
                        </div>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={() => setImportSuccess(null)}>Dismiss</button>
                </Card>
            )}

            <Card
                title={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                        <FileSpreadsheet size={18} color="var(--accent)" /> Upload CSV / JSON or Paste Exported Data
                    </span>
                }
                headerActions={
                    <>
                        {category !== 'memberships' && (
                            <Select
                                size="sm"
                                value={duplicateMode}
                                onChange={e => setDuplicateMode(e.target.value)}
                                style={{ width: 220 }}
                            >
                                <option value="skip">Duplicates: Skip existing</option>
                                <option value="update">Duplicates: Update existing</option>
                            </Select>
                        )}
                        <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                            <Upload size={14} /> Choose File
                            <input type="file" accept=".csv,.json,.txt" onChange={handleFileUpload} style={{ display: 'none' }} />
                        </label>
                    </>
                }
            >
                <div className="ui-form">
                    {fileName && (
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--accent)', fontFamily: 'var(--font-mono)' }}>
                            Loaded: {fileName} ({parsed.format.toUpperCase()})
                        </div>
                    )}

                    <textarea
                        className="input font-mono"
                        rows={6}
                        placeholder={`Paste CSV or JSON array here...\nExample header: ${SAMPLE_TEMPLATES[category].split('\n')[0]}`}
                        value={rawText}
                        onChange={e => {
                            setRawText(e.target.value)
                            setImportSuccess(null)
                            setImportFailed(false)
                        }}
                        style={{ fontSize: 'var(--text-xs)', lineHeight: 1.5 }}
                    />
                </div>
            </Card>

            {validatedRows.length > 0 && (
                <Card
                    title={`Validation Preview (${stats.total} rows)`}
                    headerActions={
                        <>
                            <span className="tag tag-success">{stats.valid} ready to import</span>
                            {stats.duplicates > 0 && (
                                <span className="tag tag-warning">{stats.duplicates} duplicate{stats.duplicates > 1 ? 's' : ''}</span>
                            )}
                            {overLimit && <span className="tag tag-danger">Up to {MAX_MEMBER_ROWS} rows at a time: split the file</span>}
                            {stats.errors > 0 && (
                                <span className="tag tag-danger">{stats.errors} error{stats.errors > 1 ? 's' : ''}</span>
                            )}
                            <button
                                className="btn btn-primary btn-sm"
                                disabled={stats.valid === 0 || emailCheckPending || overLimit || importing}
                                onClick={handleImport}
                            >
                                <Database size={14} /> {importing ? 'Importing...' : `Import ${stats.valid} Record${stats.valid === 1 ? '' : 's'}`}
                            </button>
                        </>
                    }
                >
                    <DataTable
                        columns={previewColumns}
                        data={validatedRows}
                        rowKey={row => row.rowIndex}
                    />
                </Card>
            )}

            {history.length > 0 && (
                <Card title="Migration Log (This Session)">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                        {history.map(h => (
                            <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-sm)' }}>
                                <div>
                                    <strong style={{ textTransform: 'capitalize' }}>{h.category}</strong>
                                    <span style={{ color: 'var(--text-muted)', marginLeft: 10 }}>{h.fileName}</span>
                                </div>
                                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                    <span className="tag tag-success">{h.importedCount} imported</span>
                                    <span className="font-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{h.timestamp}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </Card>
            )}
        </PageContainer>
    )
}
