const LOCAL_ACCOUNTS_KEY = 'forge_local_member_accounts'
const DELETED_ACCOUNTS_KEY = 'forge_deleted_accounts'

export function getLocalMemberAccounts() {
    try {
        const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY)
        return raw ? JSON.parse(raw) : {}
    } catch {
        return {}
    }
}

export function saveLocalMemberAccount(email, account) {
    if (!email) return
    try {
        const key = email.trim().toLowerCase()
        const current = getLocalMemberAccounts()
        current[key] = account
        localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(current))
        unmarkAccountDeletedLocally(key)
    } catch {
        // Ignore storage errors
    }
}

export function removeLocalMemberAccount(email) {
    if (!email) return
    try {
        const key = email.trim().toLowerCase()
        const current = getLocalMemberAccounts()
        if (key in current) {
            delete current[key]
            localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(current))
        }
    } catch {
        // Ignore storage errors
    }
}

export function getDeletedAccountsMap() {
    try {
        const raw = localStorage.getItem(DELETED_ACCOUNTS_KEY)
        return raw ? JSON.parse(raw) : {}
    } catch {
        return {}
    }
}

export function markAccountDeletedLocally(email) {
    if (!email) return
    try {
        const key = email.trim().toLowerCase()
        const current = getDeletedAccountsMap()
        current[key] = true
        localStorage.setItem(DELETED_ACCOUNTS_KEY, JSON.stringify(current))
    } catch {
        // Ignore storage errors
    }
}

export function unmarkAccountDeletedLocally(email) {
    if (!email) return
    try {
        const key = email.trim().toLowerCase()
        const current = getDeletedAccountsMap()
        if (key in current) {
            delete current[key]
            localStorage.setItem(DELETED_ACCOUNTS_KEY, JSON.stringify(current))
        }
    } catch {
        // Ignore storage errors
    }
}

export function isAccountDeletedLocally(email) {
    if (!email) return false
    const key = email.trim().toLowerCase()
    return Boolean(getDeletedAccountsMap()[key])
}
