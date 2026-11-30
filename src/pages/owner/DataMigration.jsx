import { useState, useMemo } from 'react'
import { useApp } from '../../context/AppContext'
import {
    parseImportInput,
    mapMemberRow,
    mapTrainerRow,
    mapMembershipUpdateRow,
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

export default function DataMigration() {
    const { state, dispatch } = useApp()
    const [category, setCategory] = useState('members')
    const [rawText, setRawText] = useState('')
    const [fileName, setFileName] = useState('')
    const [duplicateMode, setDuplicateMode] = useState('skip') // 'skip' | 'update'
    const [history, setHistory] = useState([])
    const [importSuccess, setImportSuccess] = useState(null)

    const parsed = useMemo(() => parseImportInput(rawText), [rawText])

    const validatedRows = useMemo(() => {
        if (parsed.records.length === 0) return []
        if (category === 'members') {
            return parsed.records.map((r, i) => mapMemberRow(r, i, state.members, state.trainers))
        }
        if (category === 'trainers') {
            return parsed.records.map((r, i) => mapTrainerRow(r, i, state.trainers))
        }
        return parsed.records.map((r, i) => mapMembershipUpdateRow(r, i, state.members))
    }, [parsed.records, category, state.members, state.trainers])

    const stats = useMemo(() => {
        const valid = validatedRows.filter(r => r.valid && (!r.isDuplicate || duplicateMode === 'update')).length
        const duplicates = validatedRows.filter(r => r.isDuplicate).length
        const errors = validatedRows.filter(r => !r.valid).length
        return { total: validatedRows.length, valid, duplicates, errors }
    }, [validatedRows, duplicateMode])

    const handleFileUpload = (e) => {
        const file = e.target.files?.[0]
        if (!file) return
        setFileName(file.name)
        const reader = new FileReader()
        reader.onload = (ev) => {
            setRawText(String(ev.target?.result || ''))
            setImportSuccess(null)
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
    }

    const handleImport = () => {
        const eligible = validatedRows
            .filter(r => r.valid && (!r.isDuplicate || duplicateMode === 'update'))
            .map(r => r.data)

        if (eligible.length === 0) return

        if (category === 'members') {
            dispatch({
                type: 'BULK_IMPORT_MEMBERS',
                payload: { records: eligible, updateExisting: duplicateMode === 'update' }
            })
        } else if (category === 'trainers') {
            dispatch({
                type: 'BULK_IMPORT_TRAINERS',
                payload: { records: eligible, updateExisting: duplicateMode === 'update' }
            })
        } else {
            dispatch({
                type: 'BULK_UPDATE_MEMBERSHIPS',
                payload: { records: eligible }
            })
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
    }

    return (
        <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            <div className="page-header">
                <div>
                    <h1 className="od-title">
                        <span className="font-mono" style={{ fontWeight: 800 }}>DATA</span>{' '}
                        <span className="text-gradient font-mono" style={{ fontWeight: 800 }}>MIGRATION</span>
                    </h1>
                    <p className="od-sub">Import members, trainers, and membership records from your previous software (CSV or JSON)</p>
                </div>
                <div className="page-header-actions" style={{ display: 'flex', gap: 10 }}>
                    <button className="btn btn-secondary btn-sm" onClick={handleDownloadTemplate}>
                        <Download size={14} /> Download CSV Template
                    </button>
                    <button className="btn btn-secondary btn-sm" onClick={handleLoadSample}>
                        <Sparkles size={14} /> Load Sample Data
                    </button>
                </div>
            </div>

            {/* Category Selector */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--space-4)' }}>
                {CATEGORIES.map(cat => {
                    const Icon = cat.icon
                    const active = category === cat.id
                    return (
                        <button
                            key={cat.id}
                            type="button"
                            onClick={() => switchCategory(cat.id)}
                            className="card-flat"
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
                        </button>
                    )
                })}
            </div>

            {importSuccess && (
                <div className="card-flat" style={{ borderLeft: '4px solid var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <CheckCircle2 size={20} color="var(--success)" />
                        <div>
                            <p style={{ fontWeight: 700 }}>Migration Complete — {importSuccess.importedCount} {importSuccess.category} imported</p>
                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
                                Source: {importSuccess.fileName} · {importSuccess.skippedCount} skipped · Live across all dashboards
                            </p>
                        </div>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={() => setImportSuccess(null)}>Dismiss</button>
                </div>
            )}

            {/* Upload / Paste Zone */}
            <div className="card-flat" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <FileSpreadsheet size={18} color="var(--accent)" />
                        <h3 style={{ fontWeight: 700 }}>Upload CSV / JSON or Paste Exported Data</h3>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {category !== 'memberships' && (
                            <select
                                className="input input-sm"
                                value={duplicateMode}
                                onChange={e => setDuplicateMode(e.target.value)}
                                style={{ width: 190 }}
                            >
                                <option value="skip">Duplicates: Skip existing</option>
                                <option value="update">Duplicates: Update existing</option>
                            </select>
                        )}
                        <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                            <Upload size={14} /> Choose File
                            <input type="file" accept=".csv,.json,.txt" onChange={handleFileUpload} style={{ display: 'none' }} />
                        </label>
                    </div>
                </div>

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
                    }}
                    style={{ fontSize: 12, lineHeight: 1.5 }}
                />
            </div>

            {/* Preview & Validation Table */}
            {validatedRows.length > 0 && (
                <div className="card-flat">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 'var(--space-4)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <h3 style={{ fontWeight: 700 }}>Validation Preview ({stats.total} rows)</h3>
                            <span className="tag tag-success">{stats.valid} ready to import</span>
                            {stats.duplicates > 0 && (
                                <span className="tag tag-warning">{stats.duplicates} duplicate{stats.duplicates > 1 ? 's' : ''}</span>
                            )}
                            {stats.errors > 0 && (
                                <span className="tag tag-danger">{stats.errors} error{stats.errors > 1 ? 's' : ''}</span>
                            )}
                        </div>

                        <button
                            className="btn btn-primary btn-sm"
                            disabled={stats.valid === 0}
                            onClick={handleImport}
                        >
                            <Database size={14} /> Import {stats.valid} Record{stats.valid === 1 ? '' : 's'}
                        </button>
                    </div>

                    <div style={{ overflowX: 'auto' }}>
                        <table className="rev-table" style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 12 }}>
                                    <th style={{ padding: '10px 0' }}>#</th>
                                    <th>Name</th>
                                    {category === 'members' && <><th>Email / Phone</th><th>Plan</th><th>Expiry</th><th>Amount</th></>}
                                    {category === 'trainers' && <><th>Email</th><th>Specialization</th><th>Exp</th></>}
                                    {category === 'memberships' && <><th>Plan</th><th>New Expiry</th><th>Amount</th></>}
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {validatedRows.map(row => {
                                    const d = row.data
                                    let badge = <span className="tag tag-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><CheckCircle2 size={12} /> Ready</span>
                                    if (!row.valid) {
                                        badge = <span className="tag tag-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><XCircle size={12} /> {row.errors[0]}</span>
                                    } else if (row.isDuplicate) {
                                        badge = (
                                            <span className="tag tag-warning" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                <AlertTriangle size={12} /> {duplicateMode === 'update' ? 'Will Update' : 'Duplicate (Skip)'}
                                            </span>
                                        )
                                    }

                                    return (
                                        <tr key={row.rowIndex} style={{ borderBottom: '1px solid var(--border)', fontSize: 13 }}>
                                            <td className="font-mono" style={{ padding: '10px 0', color: 'var(--text-muted)' }}>{row.rowIndex}</td>
                                            <td style={{ fontWeight: 600 }}>{d.name || '—'}</td>
                                            {category === 'members' && (
                                                <>
                                                    <td style={{ color: 'var(--text-secondary)' }}>{d.email}</td>
                                                    <td><span className="tag tag-info">{d.membershipType.toUpperCase()}</span></td>
                                                    <td className="font-mono">{d.expiryDate}</td>
                                                    <td className="font-mono">₹{Number(d.amountPaid || 0).toLocaleString()}</td>
                                                </>
                                            )}
                                            {category === 'trainers' && (
                                                <>
                                                    <td style={{ color: 'var(--text-secondary)' }}>{d.email}</td>
                                                    <td>{d.specialization}</td>
                                                    <td className="font-mono">{d.experience} yrs</td>
                                                </>
                                            )}
                                            {category === 'memberships' && (
                                                <>
                                                    <td><span className="tag tag-info">{(d.membershipType || 'regular').toUpperCase()}</span></td>
                                                    <td className="font-mono">{d.expiryDate || '—'}</td>
                                                    <td className="font-mono">{d.amountPaid ? `₹${Number(d.amountPaid).toLocaleString()}` : '—'}</td>
                                                </>
                                            )}
                                            <td>{badge}</td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Migration History */}
            {history.length > 0 && (
                <div className="card-flat">
                    <h3 style={{ fontWeight: 700, marginBottom: 'var(--space-4)' }}>Migration Log (This Session)</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {history.map(h => (
                            <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', fontSize: 13 }}>
                                <div>
                                    <strong style={{ textTransform: 'capitalize' }}>{h.category}</strong>
                                    <span style={{ color: 'var(--text-muted)', marginLeft: 10 }}>{h.fileName}</span>
                                </div>
                                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                    <span className="tag tag-success">{h.importedCount} imported</span>
                                    <span className="font-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{h.timestamp}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    )
}
