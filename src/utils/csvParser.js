// Pure-JS CSV & JSON parser + field mapper for migrating data from legacy gym software
import { computeMemberStatus, parseLocalDate, todayISO, toISODate } from './helpers'

export function parseCSV(text) {
    const rows = []
    let row = []
    let current = ''
    let inQuotes = false

    for (let i = 0; i < text.length; i++) {
        const ch = text[i]
        const next = text[i + 1]

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                current += '"'
                i++
            } else if (ch === '"') {
                inQuotes = false
            } else {
                current += ch
            }
        } else {
            if (ch === '"') {
                inQuotes = true
            } else if (ch === ',') {
                row.push(current.trim())
                current = ''
            } else if (ch === '\r' && next === '\n') {
                row.push(current.trim())
                if (row.some(cell => cell !== '')) rows.push(row)
                row = []
                current = ''
                i++
            } else if (ch === '\n' || ch === '\r') {
                row.push(current.trim())
                if (row.some(cell => cell !== '')) rows.push(row)
                row = []
                current = ''
            } else {
                current += ch
            }
        }
    }
    row.push(current.trim())
    if (row.some(cell => cell !== '')) rows.push(row)

    if (rows.length < 2) return { headers: rows[0] || [], records: [] }
    const headers = rows[0]
    const records = rows.slice(1).map(cols => {
        const obj = {}
        headers.forEach((h, idx) => {
            obj[h] = cols[idx] ?? ''
        })
        return obj
    })
    return { headers, records }
}

export function parseImportInput(rawText) {
    const trimmed = rawText.trim()
    if (!trimmed) return { headers: [], records: [], format: 'empty' }

    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
            const parsed = JSON.parse(trimmed)
            const arr = Array.isArray(parsed) ? parsed : [parsed]
            const headers = arr.length > 0 ? Object.keys(arr[0]) : []
            return { headers, records: arr, format: 'json' }
        } catch {
            // fall through to CSV
        }
    }

    const { headers, records } = parseCSV(trimmed)
    return { headers, records, format: 'csv' }
}

function pick(obj, aliases) {
    const keys = Object.keys(obj)
    for (const alias of aliases) {
        const normAlias = alias.toLowerCase().replace(/[^a-z0-9]/g, '')
        const match = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === normAlias)
        if (match && obj[match] != null && obj[match] !== '') {
            return String(obj[match]).trim()
        }
    }
    return ''
}

// Only YYYY-MM-DD: 10/01/2027 could be January or October, and the database refuses 25/12/2026
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && toISODate(parseLocalDate(value)) === value
const isPastDate = value => isDate(value) && value <= todayISO()
const dateErrors = fields => fields.filter(([, value]) => value && !isDate(value)).map(([label]) => `${label} must be a date written as YYYY-MM-DD`)
console.assert(isPastDate('2020-02-29') && !isPastDate('2021-02-29') && !isPastDate('10/01/2024') && !isPastDate('2999-01-01'), 'isPastDate')

// The amount in "₹4,500", "Rs. 4500" or "4500.50"; NaN if there is none
const parseAmount = text => Number(text.match(/\d[\d,]*(\.\d+)?/)?.[0].replace(/,/g, ''))
console.assert(parseAmount('Rs. 4,500.50') === 4500.5 && parseAmount('0') === 0 && Number.isNaN(parseAmount('')), 'parseAmount')

// A number from the file, or the fallback if the file has none
function pickNumber(raw, aliases, fallback) {
    const text = pick(raw, aliases)
    return text === '' || Number.isNaN(Number(text)) ? fallback : Number(text)
}

// The email decides; the phone only if no one has the email, because families share a phone
function findExisting(list, email, phone) {
    const digits = p => (p || '').replace(/\s+/g, '')
    return (email && list.find(x => x.email?.toLowerCase() === email.toLowerCase()))
        || (phone && list.find(x => digits(x.phone) === digits(phone)))
        || null
}

// An email is also the person's login, so an import never changes it
const emailConflict = (existing, email) => existing && email && existing.email?.toLowerCase() !== email.toLowerCase()
    ? [`Phone number belongs to ${existing.name}, who has a different email`]
    : []

// For someone already in Forge, only the values in the file change. Defaults are for new people only.
export function mapMemberRow(raw, index, existingMembers = [], trainers = []) {
    const email = pick(raw, ['email', 'email_address', 'mail'])
    const phone = pick(raw, ['phone', 'mobile', 'contact', 'phone_number', 'whatsapp'])
    const existing = findExisting(existingMembers, email, phone)

    const name = pick(raw, ['name', 'full_name', 'fullname', 'member_name', 'client_name']) || existing?.name || ''
    const rawType = pick(raw, ['membershipType', 'membership_type', 'plan_type', 'type', 'tier']).toLowerCase()
    const fileType = rawType.includes('pt') || rawType.includes('personal') || rawType.includes('premium') ? 'pt' : 'regular'
    const membershipType = rawType || !existing ? fileType : existing.membershipType
    const fileJoin = pick(raw, ['joinDate', 'join_date', 'start_date', 'joined'])
    const joinDate = fileJoin || (existing ? existing.joinDate : todayISO())
    // A new member's join date in the old software is when they first joined, unless the file says otherwise
    const fileOriginalJoin = pick(raw, ['originalJoinDate', 'original_join_date', 'member_since', 'first_joined'])
    const dob = pick(raw, ['dob', 'date_of_birth', 'birth_date'])
    const fileExpiry = pick(raw, ['expiryDate', 'expiry_date', 'end_date', 'expiry', 'valid_until'])
    const expiryDate = fileExpiry || existing?.expiryDate || ''
    const amountText = pick(raw, ['amountPaid', 'amount_paid', 'amount', 'fee', 'price'])
    const amountPaid = amountText ? parseAmount(amountText) : existing?.amountPaid ?? 0
    const trainerRef = pick(raw, ['trainerId', 'trainer_id', 'trainer', 'trainer_name'])
    const matchedTrainer = trainers.find(t =>
        t.id === trainerRef || t.name.toLowerCase() === trainerRef.toLowerCase()
    )

    const errors = emailConflict(existing, email)
    if (!name) errors.push('Missing name')
    if (!expiryDate && !existing) errors.push('Missing expiry date')
    errors.push(...dateErrors([['Expiry date', fileExpiry], ['Join date', fileJoin]]))
    if (Number.isNaN(amountPaid)) errors.push('Amount paid must be a number')
    for (const [label, value] of [['Date of birth', dob], ['Original join date', fileOriginalJoin]]) {
        if (value && !isPastDate(value)) errors.push(`${label} must be a past date written as YYYY-MM-DD`)
    }

    return {
        rowIndex: index + 1,
        valid: errors.length === 0,
        errors,
        isDuplicate: !!existing,
        existingId: existing?.id || null,
        data: {
            avatar: null,
            ...existing, // keep what the file doesn't cover (date of birth, plan, discount...)
            id: existing?.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `member-mig-${Date.now()}-${index}`),
            name,
            email: existing?.email || email || `${name.toLowerCase().replace(/\s+/g, '.')}@migrated.forge`,
            phone: phone || (existing ? existing.phone : '+91 00000 00000'),
            age: pickNumber(raw, ['age'], existing?.age ?? null),
            weight: pickNumber(raw, ['weight', 'weight_kg'], existing ? existing.weight : 70),
            height: pickNumber(raw, ['height', 'height_cm'], existing?.height ?? null),
            goal: pick(raw, ['goal', 'fitness_goal', 'objective']) || existing?.goal || 'General Fitness',
            membershipType,
            trainerId: matchedTrainer?.id || existing?.trainerId || null, // never a guess: a trainer can claim them
            status: computeMemberStatus(expiryDate, existing?.status),
            joinDate,
            dob: dob || existing?.dob || '',
            originalJoinDate: fileOriginalJoin || (existing ? existing.originalJoinDate : isPastDate(joinDate) ? joinDate : '') || '',
            imported: existing ? Boolean(existing.imported) : true,
            expiryDate,
            amountPaid,
            streak: pickNumber(raw, ['streak'], existing?.streak ?? 0),
            totalWorkouts: pickNumber(raw, ['totalWorkouts', 'total_workouts', 'workouts'], existing?.totalWorkouts ?? 0),
            points: pickNumber(raw, ['points'], existing?.points ?? 0),
            badges: existing?.badges || ['first-flame'],
        }
    }
}

// Like mapMemberRow: for a trainer already in Forge, only the values in the file change
export function mapTrainerRow(raw, index, existingTrainers = []) {
    const email = pick(raw, ['email', 'email_address'])
    const phone = pick(raw, ['phone', 'mobile', 'contact'])
    const existing = findExisting(existingTrainers, email, phone)

    const name = pick(raw, ['name', 'full_name', 'trainer_name']) || existing?.name || ''
    const fileJoin = pick(raw, ['joinDate', 'join_date', 'start_date'])
    const experience = pickNumber(raw, ['experience', 'years', 'exp'], existing ? existing.experience : 2)
    const rating = Number(pick(raw, ['rating'])) || 4.7
    const certsRaw = pick(raw, ['certifications', 'certs', 'certificates'])
    const certifications = certsRaw ? certsRaw.split(/[;|]/).map(s => s.trim()).filter(Boolean) : existing?.certifications || ['CPT Certified']

    const errors = emailConflict(existing, email)
    if (!name) errors.push('Missing name')
    if (experience < 0) errors.push('Experience cannot be negative')
    errors.push(...dateErrors([['Join date', fileJoin]]))

    return {
        rowIndex: index + 1,
        valid: errors.length === 0,
        errors,
        isDuplicate: !!existing,
        existingId: existing?.id || null,
        data: {
            avatar: null,
            status: 'active',
            activeClients: [],
            clientCount: Number(pick(raw, ['clientCount', 'client_count', 'clients'])) || 0,
            rating: Math.min(5, Math.max(1, rating)),
            ...existing, // client count and rating are worked out by Forge, so the file never changes them
            id: existing?.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `trainer-mig-${Date.now()}-${index}`),
            name,
            email: existing?.email || email || `${name.toLowerCase().replace(/\s+/g, '.')}@forgegym.com`,
            phone: phone || (existing ? existing.phone : '+91 00000 00000'),
            specialization: pick(raw, ['specialization', 'specialty', 'focus']) || existing?.specialization || 'General Conditioning',
            experience,
            certifications,
            joinDate: fileJoin || (existing ? existing.joinDate : todayISO()),
            sessionsThisMonth: pickNumber(raw, ['sessionsThisMonth', 'sessions'], existing?.sessionsThisMonth ?? 0),
        }
    }
}

export function mapMembershipUpdateRow(raw, index, existingMembers = []) {
    const email = pick(raw, ['email', 'email_address'])
    const phone = pick(raw, ['phone', 'mobile', 'contact'])
    const name = pick(raw, ['name', 'full_name', 'member_name'])

    const matched = existingMembers.find(m =>
        (email && m.email?.toLowerCase() === email.toLowerCase()) ||
        (phone && m.phone && m.phone.replace(/\s+/g, '') === phone.replace(/\s+/g, '')) ||
        (name && m.name?.toLowerCase() === name.toLowerCase())
    )

    const expiryDate = pick(raw, ['expiryDate', 'expiry_date', 'end_date', 'expiry', 'valid_until'])
    const amountPaid = parseAmount(pick(raw, ['amountPaid', 'amount_paid', 'amount', 'fee', 'price']))
    const rawType = pick(raw, ['membershipType', 'membership_type', 'plan_type', 'type', 'tier']).toLowerCase()

    const errors = []
    if (!matched) errors.push('Member not found (match by email, phone, or exact name)')
    if (!expiryDate && !amountPaid && !rawType) errors.push('No membership fields to update')
    errors.push(...dateErrors([['Expiry date', expiryDate]]))

    const updates = { id: matched?.id }
    if (expiryDate) {
        updates.expiryDate = expiryDate
        updates.status = computeMemberStatus(expiryDate)
    }
    if (amountPaid) updates.amountPaid = amountPaid
    if (rawType) updates.membershipType = rawType.includes('pt') || rawType.includes('personal') ? 'pt' : 'regular'

    return {
        rowIndex: index + 1,
        valid: errors.length === 0,
        errors,
        isDuplicate: false,
        existingId: matched?.id || null,
        data: {
            ...matched,
            ...updates,
            name: matched?.name || name || email || `Row ${index + 1}`,
        }
    }
}

// The whole file is saved at once, and the database refuses all of it if two rows are for the same email
export function flagRepeatedRows(rows) {
    const firstRow = new Map()
    return rows.map(r => {
        const email = (r.data.email || '').trim().toLowerCase()
        if (!r.valid || !email) return r
        if (firstRow.has(email)) return { ...r, valid: false, errors: [`Same email or person as row ${firstRow.get(email)}`] }
        firstRow.set(email, r.rowIndex)
        return r
    })
}

export const SAMPLE_TEMPLATES = {
    members: `name,email,phone,age,weight,height,goal,membershipType,originalJoinDate,joinDate,expiryDate,amountPaid,trainer
Rohan Kulkarni,rohan.k@email.com,+91 98111 22334,29,78,176,Muscle Gain,pt,2024-06-15,2026-01-10,2026-07-10,15000,Priya Sharma
Ananya Iyer,ananya.i@email.com,+91 98222 33445,26,60,164,Weight Loss,regular,,2026-02-01,2026-08-01,7500,
Vikram Desai,vikram.d@email.com,+91 98333 44556,34,84,180,Strength & Power,pt,,2026-03-01,2026-09-01,15000,Rohit Verma`,

    trainers: `name,email,phone,specialization,experience,rating,certifications,joinDate
Karan Malhotra,karan@forgegym.com,+91 99111 88222,Olympic Lifting & Strength,7,4.9,CSCS;USA-W L1,2025-05-01
Neha Kapoor,neha@forgegym.com,+91 99222 77333,Pilates & Core Mobility,5,4.8,ACE CPT;RYT-200,2025-09-15`,

    memberships: `email,membershipType,expiryDate,amountPaid
arjun@email.com,pt,2027-03-15,15000
sneha@email.com,pt,2026-11-01,12000`
}
