import {
    account,
    databases,
    DB_ID,
    COLLECTIONS,
    Query,
} from './appwrite';
import { normalizeProfileDoc } from './story-utils';

export const ROLES = {
    ADMIN: 'superadmin',
    EDITOR: 'editor',
    WRITER: 'staff_writer',
};

const USER_KEY = 'explainer_admin_user';
const SUSPENSION_POLL_MS = 5 * 60 * 1000;

function storeUser(user) {
    if (typeof window === 'undefined') return;
    if (user) window.localStorage.setItem(USER_KEY, JSON.stringify(user));
    else window.localStorage.removeItem(USER_KEY);
}

function forceSignOut(redirectTo = '/admin/login?error=suspended') {
    storeUser(null);
    if (typeof window !== 'undefined') window.location.href = redirectTo;
}

async function getProfileForUser(userId) {
    const response = await databases.listDocuments(DB_ID, COLLECTIONS.PROFILES, [
        Query.equal('userId', userId),
        Query.limit(1),
    ]);
    const doc = response.documents?.[0];
    return doc ? normalizeProfileDoc(doc) : null;
}

export const fetchSyncUser = async () => {
    if (typeof window === 'undefined') return null;

    let authUser;
    try {
        authUser = await account.get();
    } catch (error) {
        storeUser(null);
        return null;
    }
    if (!authUser) {
        storeUser(null);
        return null;
    }

    try {
        const profile = await getProfileForUser(authUser.$id);
        if (!profile) {
            storeUser(null);
            return null;
        }

        const sessionUser = {
            id: authUser.$id,
            name: profile.name || authUser.name,
            role: profile.role,
            email: profile.email || authUser.email,
            status: profile.status,
            categories: profile.categories || [],
        };

        if (sessionUser.status === 'suspended') {
            try {
                await account.deleteSession('current');
            } catch (error) {
                // ignore — the local session is cleared either way
            }
            forceSignOut();
            return null;
        }

        storeUser(sessionUser);
        return sessionUser;
    } catch (error) {
        console.error('Error loading user profile:', error);
        return null;
    }
};

if (typeof window !== 'undefined') {
    setInterval(async () => {
        if (!getCurrentUser()) return;
        try {
            const authUser = await account.get();
            const profile = await getProfileForUser(authUser.$id);
            if (!profile || profile.status === 'suspended') {
                forceSignOut();
            }
        } catch (error) {
            forceSignOut('/admin/login');
        }
    }, SUSPENSION_POLL_MS);
}

export const loginWithEmail = async (email, password) => {
    try {
        await account.createEmailPasswordSession(email, password);
        return await fetchSyncUser();
    } catch (error) {
        console.error('Login error:', error);
        throw error;
    }
};

export const acceptInvite = async (token, password, name) => {
    try {
        const response = await fetch('/api/admin/accept-invite', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token, password, name }),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
            throw new Error(payload?.message || payload?.error || 'Failed to accept invitation');
        }
        return payload;
    } catch (error) {
        console.error('Invite acceptance error:', error);
        throw error;
    }
};

export const requestPasswordReset = async (email) => {
    try {
        return await account.createRecovery(email, `${window.location.origin}/admin/login`);
    } catch (error) {
        console.error('Password reset request error:', error);
        throw error;
    }
};

export const completePasswordReset = async (token, newPassword, userId) => {
    try {
        if (!userId) {
            throw new Error('Recovery link is missing its user id. Please request a new reset email.');
        }
        const result = await account.updateRecovery(userId, token, newPassword);
        storeUser(null);
        return result;
    } catch (error) {
        console.error('Password reset completion error:', error);
        throw error;
    }
};

export const getCurrentUser = () => {
    if (typeof window === 'undefined') return null;
    const saved = window.localStorage.getItem(USER_KEY);
    return saved ? JSON.parse(saved) : null;
};

export const logout = async () => {
    if (typeof window === 'undefined') return;
    try {
        await account.deleteSession('current');
    } catch (error) {
        // The local session is cleared regardless of the network result.
    }
    storeUser(null);
    window.location.href = '/admin/login';
};
