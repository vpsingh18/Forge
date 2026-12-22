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
        if (match && obj[match] !== undefined && obj[match] !== '') {
            return String(obj[match]).trim()
        }
    }
    return ''
}

const isPastDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && toISODate(parseLocalDate(value)) === value && value <= todayISO()
console.assert(isPastDate('2020-02-29') && !isPastDate('2021-02-29') && !isPastDate('10/01/2024') && !isPastDate('2999-01-01'), 'isPastDate')

export function mapMemberRow(raw, index, existingMembers = [], trainers = []) {
    const name = pick(raw, ['name', 'full_name', 'fullname', 'member_name', 'client_name'])
    const email = pick(raw, ['email', 'email_address', 'mail'])
    const phone = pick(raw, ['phone', 'mobile', 'contact', 'phone_number', 'whatsapp'])
    const age = Number(pick(raw, ['age'])) || null
    const weight = Number(pick(raw, ['weight', 'weight_kg'])) || 70
    const height = Number(pick(raw, ['height', 'height_cm'])) || null
    const goal = pick(raw, ['goal', 'fitness_goal', 'objective']) || 'General Fitness'
    const rawType = pick(raw, ['membershipType', 'membership_type', 'plan_type', 'type', 'tier']).toLowerCase()
    const membershipType = rawType.includes('pt') || rawType.includes('personal') || rawType.includes('premium') ? 'pt' : 'regular'
    const joinDate = pick(raw, ['joinDate', 'join_date', 'start_date', 'joined']) || todayISO()
    // A new member's join date in the old software is when they first joined, unless the file says otherwise
    const fileOriginalJoin = pick(raw, ['originalJoinDate', 'original_join_date', 'member_since', 'first_joined'])
    const dob = pick(raw, ['dob', 'date_of_birth', 'birth_date'])
    const expiryDate = pick(raw, ['expiryDate', 'expiry_date', 'end_date', 'expiry', 'valid_until']) || toISODate(new Date(Date.now() + 90 * 86400000))
    const amountPaid = Number(pick(raw, ['amountPaid', 'amount_paid', 'amount', 'fee', 'price']).replace(/[^0-9.]/g, '')) || (membershipType === 'pt' ? 12000 : 4500)
    const trainerRef = pick(raw, ['trainerId', 'trainer_id', 'trainer', 'trainer_name'])
    const matchedTrainer = trainers.find(t =>
        t.id === trainerRef || t.name.toLowerCase() === trainerRef.toLowerCase()
    )

    const duplicate = existingMembers.find(m =>
        (email && m.email?.toLowerCase() === email.toLowerCase()) ||
        (phone && m.phone && m.phone.replace(/\s+/g, '') === phone.replace(/\s+/g, ''))
    )

    const errors = []
    if (!name) errors.push('Missing name')
    for (const [label, value] of [['Date of birth', dob], ['Original join date', fileOriginalJoin]]) {
        if (value && !isPastDate(value)) errors.push(`${label} must be a past date written as YYYY-MM-DD`)
    }

    const status = computeMemberStatus(expiryDate)

    return {
        rowIndex: index + 1,
        valid: errors.length === 0,
        errors,
        isDuplicate: !!duplicate,
        existingId: duplicate?.id || null,
        data: {
            ...duplicate, // keep what the file doesn't cover (date of birth, plan, discount...)
            id: duplicate?.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `member-mig-${Date.now()}-${index}`),
            name,
            email: email || `${name.toLowerCase().replace(/\s+/g, '.')}@migrated.forge`,
            phone: phone || '+91 00000 00000',
            age,
            weight,
            height,
            goal,
            membershipType,
            trainerId: matchedTrainer?.id || (membershipType === 'pt' ? trainers[0]?.id || null : null),
            status,
            joinDate,
            dob: dob || duplicate?.dob || '',
            originalJoinDate: fileOriginalJoin || (duplicate ? duplicate.originalJoinDate : isPastDate(joinDate) ? joinDate : '') || '',
            imported: duplicate ? Boolean(duplicate.imported) : true,
            expiryDate,
            amountPaid,
            streak: Number(pick(raw, ['streak'])) || 0,
            totalWorkouts: Number(pick(raw, ['totalWorkouts', 'total_workouts', 'workouts'])) || 0,
            points: Number(pick(raw, ['points'])) || 0,
            badges: duplicate?.badges || ['first-flame'],
            avatar: null,
        }
    }
}

export function mapTrainerRow(raw, index, existingTrainers = []) {
    const name = pick(raw, ['name', 'full_name', 'trainer_name'])
    const email = pick(raw, ['email', 'email_address'])
    const phone = pick(raw, ['phone', 'mobile', 'contact'])
    const specialization = pick(raw, ['specialization', 'specialty', 'focus']) || 'General Conditioning'
    const experience = Number(pick(raw, ['experience', 'years', 'exp'])) || 2
    const rating = Number(pick(raw, ['rating'])) || 4.7
    const certsRaw = pick(raw, ['certifications', 'certs', 'certificates'])
    const certifications = certsRaw ? certsRaw.split(/[;|]/).map(s => s.trim()).filter(Boolean) : ['CPT Certified']
    const joinDate = pick(raw, ['joinDate', 'join_date', 'start_date']) || todayISO()

    const duplicate = existingTrainers.find(t =>
        (email && t.email?.toLowerCase() === email.toLowerCase()) ||
        (phone && t.phone && t.phone.replace(/\s+/g, '') === phone.replace(/\s+/g, ''))
    )

    const errors = []
    if (!name) errors.push('Missing name')
    if (experience < 0) errors.push('Experience cannot be negative')

    return {
        rowIndex: index + 1,
        valid: errors.length === 0,
        errors,
        isDuplicate: !!duplicate,
        existingId: duplicate?.id || null,
        data: {
            id: duplicate?.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `trainer-mig-${Date.now()}-${index}`),
            name,
            email: email || `${name.toLowerCase().replace(/\s+/g, '.')}@forgegym.com`,
            phone: phone || '+91 00000 00000',
            specialization,
            experience,
            rating: Math.min(5, Math.max(1, rating)),
            clientCount: Number(pick(raw, ['clientCount', 'client_count', 'clients'])) || 0,
            activeClients: duplicate?.activeClients || [],
            certifications,
            status: 'active',
            joinDate,
            sessionsThisMonth: Number(pick(raw, ['sessionsThisMonth', 'sessions'])) || 0,
            avatar: null,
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
    const amountPaid = Number(pick(raw, ['amountPaid', 'amount_paid', 'amount', 'fee', 'price']).replace(/[^0-9.]/g, ''))
    const rawType = pick(raw, ['membershipType', 'membership_type', 'plan_type', 'type', 'tier']).toLowerCase()

    const errors = []
    if (!matched) errors.push('Member not found (match by email, phone, or exact name)')
    if (!expiryDate && !amountPaid && !rawType) errors.push('No membership fields to update')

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
