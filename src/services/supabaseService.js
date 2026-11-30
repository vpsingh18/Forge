import { supabase, isSupabaseConfigured } from '../lib/supabase'

const isUuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

// ── Row Mappers (DB snake_case <-> App camelCase) ─────────────────────────────

export function fromDbMember(row) {
    return {
        id: row.id,
        profileId: row.profile_id || null,
        trainerId: row.trainer_id || null,
        name: row.name,
        email: row.email,
        phone: row.phone || '',
        age: row.age ?? 25,
        weight: Number(row.weight ?? 70),
        height: Number(row.height ?? 170),
        goal: row.goal || 'General Fitness',
        membershipType: row.membership_type || 'regular',
        status: row.status || 'active',
        joinDate: row.join_date || '',
        expiryDate: row.expiry_date || '',
        amountPaid: Number(row.amount_paid ?? 0),
        streak: row.streak ?? 0,
        totalWorkouts: row.total_workouts ?? 0,
        points: row.points ?? 0,
        badges: row.badges || [],
        avatar: null,
    }
}

export function toDbMember(m) {
    const row = {
        name: m.name,
        email: m.email,
        phone: m.phone || null,
        age: m.age ? Number(m.age) : null,
        weight: m.weight ? Number(m.weight) : null,
        height: m.height ? Number(m.height) : null,
        goal: m.goal || 'General Fitness',
        membership_type: m.membershipType || 'regular',
        trainer_id: isUuid(m.trainerId) ? m.trainerId : null,
        status: m.status || 'active',
        join_date: m.joinDate || new Date().toISOString().split('T')[0],
        expiry_date: m.expiryDate || null,
        amount_paid: Number(m.amountPaid ?? 0),
        streak: Number(m.streak ?? 0),
        total_workouts: Number(m.totalWorkouts ?? 0),
        points: Number(m.points ?? 0),
        badges: m.badges || [],
    }
    if (isUuid(m.id)) row.id = m.id
    return row
}

export function fromDbTrainer(row) {
    return {
        id: row.id,
        profileId: row.profile_id || null,
        name: row.name,
        email: row.email,
        phone: row.phone || '',
        specialization: row.specialization || 'General Conditioning',
        experience: row.experience ?? 0,
        rating: Number(row.rating ?? 4.8),
        clientCount: 0,
        activeClients: [],
        certifications: row.certifications || [],
        status: row.status || 'active',
        joinDate: row.join_date || '',
        sessionsThisMonth: row.sessions_this_month ?? 0,
        avatar: null,
    }
}

export function toDbTrainer(t) {
    const row = {
        name: t.name,
        email: t.email,
        phone: t.phone || null,
        specialization: t.specialization || 'General Conditioning',
        experience: Number(t.experience ?? 0),
        rating: Number(t.rating ?? 4.8),
        certifications: t.certifications || [],
        status: t.status || 'active',
        join_date: t.joinDate || new Date().toISOString().split('T')[0],
        sessions_this_month: Number(t.sessionsThisMonth ?? 0),
    }
    if (isUuid(t.id)) row.id = t.id
    return row
}

export function fromDbDiet(row) {
    return {
        id: row.id,
        memberId: row.member_id,
        trainerId: row.trainer_id,
        targetCalories: row.target_calories,
        targetProtein: row.target_protein,
        targetCarbs: row.target_carbs,
        targetFat: row.target_fat,
        meals: row.meals || [],
        createdAt: row.created_at?.split('T')[0] || '',
    }
}

export function fromDbSession(row) {
    return {
        id: row.id,
        trainerId: row.trainer_id,
        memberId: row.member_id,
        clientName: row.client_name,
        date: row.date,
        timeFrom: row.time_from,
        timeTo: row.time_to || '',
        notes: row.notes || '',
        status: row.status,
    }
}

export function fromDbClientAttendance(row) {
    return {
        id: row.id,
        memberId: row.member_id,
        memberName: row.member_name,
        date: row.date,
        time: row.time,
        markedBy: row.marked_by,
    }
}

export function fromDbTrainerAttendance(row) {
    return {
        id: row.id,
        trainerId: row.trainer_id,
        date: row.date,
        checkIn: row.check_in,
        checkOut: row.check_out,
        status: row.status,
    }
}

export function fromDbNotification(row) {
    return {
        id: row.id,
        title: row.title,
        message: row.message,
        audience: row.audience,
        channel: row.channel,
        recipientCount: row.recipient_count,
        sentAt: row.sent_at ? new Date(row.sent_at).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '',
    }
}

export function fromDbMessage(row) {
    return {
        id: row.id,
        senderId: row.sender_id,
        receiverId: row.receiver_id,
        content: row.content,
        sentAt: row.sent_at?.split('T')[0] || '',
    }
}

// ── Fetch All Initial Data ────────────────────────────────────────────────────

export async function fetchAllData() {
    if (!isSupabaseConfigured || !supabase) return null

    const [
        membersRes,
        trainersRes,
        workoutsRes,
        dietsRes,
        programsRes,
        progressRes,
        sessionsRes,
        trainerAttRes,
        clientAttRes,
        notifsRes,
        msgsRes,
    ] = await Promise.all([
        supabase.from('members').select('*').order('created_at', { ascending: true }),
        supabase.from('trainers').select('*').order('created_at', { ascending: true }),
        supabase.from('workouts').select('*').order('created_at', { ascending: true }),
        supabase.from('diets').select('*'),
        supabase.from('programs').select('*').order('created_at', { ascending: true }),
        supabase.from('progress_logs').select('*').order('date', { ascending: true }),
        supabase.from('sessions').select('*').order('date', { ascending: true }),
        supabase.from('trainer_attendance').select('*').order('date', { ascending: false }),
        supabase.from('client_attendance').select('*').order('date', { ascending: false }),
        supabase.from('notifications').select('*').order('sent_at', { ascending: false }),
        supabase.from('messages').select('*').order('sent_at', { ascending: true }),
    ])

    const members = (membersRes.data || []).map(fromDbMember)
    const trainers = (trainersRes.data || []).map(fromDbTrainer).map(t => {
        const assigned = members.filter(m => m.trainerId === t.id)
        return { ...t, clientCount: assigned.length, activeClients: assigned.map(m => m.id) }
    })

    // Group progress_logs by memberId to match AppContext shape
    const progressMap = new Map()
    for (const row of progressRes.data || []) {
        const log = {
            id: row.id,
            date: row.date,
            weight: Number(row.weight),
            bmi: Number(row.bmi),
            bodyFat: Number(row.body_fat),
            fatFreeWeight: Number(row.fat_free_weight),
            visceralFat: row.visceral_fat,
            muscleMass: Number(row.muscle_mass),
            boneMass: Number(row.bone_mass),
            bodyWater: Number(row.body_water),
            age: row.metabolic_age,
        }
        if (!progressMap.has(row.member_id)) progressMap.set(row.member_id, [])
        progressMap.get(row.member_id).push(log)
    }
    const progressLogs = Array.from(progressMap.entries()).map(([memberId, logs]) => ({ memberId, logs }))

    return {
        members,
        trainers,
        workouts: (workoutsRes.data || []).map(w => ({
            id: w.id,
            memberId: w.member_id,
            trainerId: w.trainer_id,
            name: w.name,
            day: w.day,
            exercises: w.exercises || [],
        })),
        diets: (dietsRes.data || []).map(fromDbDiet),
        programs: programsRes.data || [],
        progressLogs,
        sessions: (sessionsRes.data || []).map(fromDbSession),
        trainerAttendance: (trainerAttRes.data || []).map(fromDbTrainerAttendance),
        clientAttendance: (clientAttRes.data || []).map(fromDbClientAttendance),
        notifications: (notifsRes.data || []).map(fromDbNotification),
        messages: (msgsRes.data || []).map(fromDbMessage),
    }
}

// ── Mutations ─────────────────────────────────────────────────────────────────

export const db = {
    async addMember(member) {
        if (!isSupabaseConfigured || !supabase) return
        const { error } = await supabase.from('members').upsert(toDbMember(member), { onConflict: 'email' })
        if (error) console.error('Supabase addMember error:', error.message)
    },

    async updateMember(payload) {
        if (!isSupabaseConfigured || !supabase || !isUuid(payload.id)) return
        const patch = {}
        if (payload.name !== undefined) patch.name = payload.name
        if (payload.email !== undefined) patch.email = payload.email
        if (payload.phone !== undefined) patch.phone = payload.phone
        if (payload.age !== undefined) patch.age = Number(payload.age)
        if (payload.weight !== undefined) patch.weight = Number(payload.weight)
        if (payload.height !== undefined) patch.height = Number(payload.height)
        if (payload.goal !== undefined) patch.goal = payload.goal
        if (payload.membershipType !== undefined) patch.membership_type = payload.membershipType
        if (payload.trainerId !== undefined) patch.trainer_id = isUuid(payload.trainerId) ? payload.trainerId : null
        if (payload.status !== undefined) patch.status = payload.status
        if (payload.expiryDate !== undefined) patch.expiry_date = payload.expiryDate
        if (payload.amountPaid !== undefined) patch.amount_paid = Number(payload.amountPaid)
        if (payload.points !== undefined) patch.points = Number(payload.points)
        if (payload.streak !== undefined) patch.streak = Number(payload.streak)
        if (payload.totalWorkouts !== undefined) patch.total_workouts = Number(payload.totalWorkouts)
        if (payload.badges !== undefined) patch.badges = payload.badges

        const { error } = await supabase.from('members').update(patch).eq('id', payload.id)
        if (error) console.error('Supabase updateMember error:', error.message)
    },

    async deleteMember(id) {
        if (!isSupabaseConfigured || !supabase || !isUuid(id)) return
        const { error } = await supabase.from('members').delete().eq('id', id)
        if (error) console.error('Supabase deleteMember error:', error.message)
    },

    async bulkImportMembers(records) {
        if (!isSupabaseConfigured || !supabase || !records.length) return
        const rows = records.map(toDbMember)
        const { error } = await supabase.from('members').upsert(rows, { onConflict: 'email' })
        if (error) console.error('Supabase bulkImportMembers error:', error.message)
    },

    async addTrainer(trainer) {
        if (!isSupabaseConfigured || !supabase) return
        const { error } = await supabase.from('trainers').upsert(toDbTrainer(trainer), { onConflict: 'email' })
        if (error) console.error('Supabase addTrainer error:', error.message)
    },

    async updateTrainer(payload) {
        if (!isSupabaseConfigured || !supabase || !isUuid(payload.id)) return
        const patch = {}
        if (payload.name !== undefined) patch.name = payload.name
        if (payload.email !== undefined) patch.email = payload.email
        if (payload.phone !== undefined) patch.phone = payload.phone
        if (payload.specialization !== undefined) patch.specialization = payload.specialization
        if (payload.experience !== undefined) patch.experience = Number(payload.experience)
        if (payload.rating !== undefined) patch.rating = Number(payload.rating)
        if (payload.certifications !== undefined) patch.certifications = payload.certifications
        if (payload.status !== undefined) patch.status = payload.status
        const { error } = await supabase.from('trainers').update(patch).eq('id', payload.id)
        if (error) console.error('Supabase updateTrainer error:', error.message)
    },

    async deleteTrainer(id) {
        if (!isSupabaseConfigured || !supabase || !isUuid(id)) return
        const { error } = await supabase.from('trainers').delete().eq('id', id)
        if (error) console.error('Supabase deleteTrainer error:', error.message)
    },

    async bulkImportTrainers(records) {
        if (!isSupabaseConfigured || !supabase || !records.length) return
        const rows = records.map(toDbTrainer)
        const { error } = await supabase.from('trainers').upsert(rows, { onConflict: 'email' })
        if (error) console.error('Supabase bulkImportTrainers error:', error.message)
    },

    async addProgram(program) {
        if (!isSupabaseConfigured || !supabase) return
        const row = {
            ...(isUuid(program.id) ? { id: program.id } : {}),
            name: program.name,
            goal: program.goal || null,
            level: program.level || null,
            days: program.days || [],
        }
        const { error } = await supabase.from('programs').insert(row)
        if (error) console.error('Supabase addProgram error:', error.message)
    },

    async deleteProgram(id) {
        if (!isSupabaseConfigured || !supabase || !isUuid(id)) return
        const { error } = await supabase.from('programs').delete().eq('id', id)
        if (error) console.error('Supabase deleteProgram error:', error.message)
    },

    async addProgressLog(memberId, log) {
        if (!isSupabaseConfigured || !supabase || !isUuid(memberId)) return
        const { error } = await supabase.from('progress_logs').insert({
            member_id: memberId,
            date: log.date || new Date().toISOString().split('T')[0],
            weight: log.weight ?? null,
            bmi: log.bmi ?? null,
            body_fat: log.bodyFat ?? null,
            fat_free_weight: log.fatFreeWeight ?? null,
            visceral_fat: log.visceralFat ?? null,
            muscle_mass: log.muscleMass ?? null,
            bone_mass: log.boneMass ?? null,
            body_water: log.bodyWater ?? null,
            metabolic_age: log.age ?? null,
        })
        if (error) console.error('Supabase addProgressLog error:', error.message)
    },

    async saveDietPlan(diet) {
        if (!isSupabaseConfigured || !supabase || !isUuid(diet.memberId)) return
        const { error } = await supabase.from('diets').upsert({
            member_id: diet.memberId,
            trainer_id: isUuid(diet.trainerId) ? diet.trainerId : null,
            target_calories: Number(diet.targetCalories || 2400),
            target_protein: Number(diet.targetProtein || 160),
            target_carbs: Number(diet.targetCarbs || 260),
            target_fat: Number(diet.targetFat || 70),
            meals: diet.meals || [],
            updated_at: new Date().toISOString(),
        }, { onConflict: 'member_id' })
        if (error) console.error('Supabase saveDietPlan error:', error.message)
    },

    async addSession(session) {
        if (!isSupabaseConfigured || !supabase) return
        const { error } = await supabase.from('sessions').insert({
            ...(isUuid(session.id) ? { id: session.id } : {}),
            trainer_id: isUuid(session.trainerId) ? session.trainerId : null,
            member_id: isUuid(session.memberId) ? session.memberId : null,
            client_name: session.clientName,
            date: session.date,
            time_from: session.timeFrom,
            time_to: session.timeTo || null,
            notes: session.notes || null,
            status: session.status || 'Pending',
        })
        if (error) console.error('Supabase addSession error:', error.message)
    },

    async updateSessionStatus(id, status) {
        if (!isSupabaseConfigured || !supabase || !isUuid(id)) return
        const { error } = await supabase.from('sessions').update({ status }).eq('id', id)
        if (error) console.error('Supabase updateSessionStatus error:', error.message)
    },

    async addClientAttendance(record) {
        if (!isSupabaseConfigured || !supabase || !isUuid(record.memberId)) return
        const { error } = await supabase.from('client_attendance').insert({
            member_id: record.memberId,
            member_name: record.memberName,
            date: record.date,
            time: record.time,
            marked_by: isUuid(record.markedBy) ? record.markedBy : null,
        })
        if (error) console.error('Supabase addClientAttendance error:', error.message)
    },

    async upsertTrainerAttendance(record) {
        if (!isSupabaseConfigured || !supabase || !isUuid(record.trainerId)) return
        const { error } = await supabase.from('trainer_attendance').upsert({
            trainer_id: record.trainerId,
            date: record.date,
            check_in: record.checkIn || null,
            check_out: record.checkOut || null,
            status: record.status || 'Present',
        }, { onConflict: 'trainer_id,date' })
        if (error) console.error('Supabase upsertTrainerAttendance error:', error.message)
    },

    async updateWorkoutExercises(workoutId, exercises) {
        if (!isSupabaseConfigured || !supabase || !isUuid(workoutId)) return
        const { error } = await supabase.from('workouts').update({ exercises }).eq('id', workoutId)
        if (error) console.error('Supabase updateWorkoutExercises error:', error.message)
    },

    async addNotification(notif) {
        if (!isSupabaseConfigured || !supabase) return
        const { error } = await supabase.from('notifications').insert({
            title: notif.title,
            message: notif.message,
            audience: notif.audience || 'all',
            channel: notif.channel || 'Push Notification',
            recipient_count: Number(notif.recipientCount || 0),
        })
        if (error) console.error('Supabase addNotification error:', error.message)
    },

    async addMessage(msg) {
        if (!isSupabaseConfigured || !supabase) return
        if (!isUuid(msg.senderId) || !isUuid(msg.receiverId)) return
        const { error } = await supabase.from('messages').insert({
            sender_id: msg.senderId,
            receiver_id: msg.receiverId,
            content: msg.content,
        })
        if (error) console.error('Supabase addMessage error:', error.message)
    },
}
