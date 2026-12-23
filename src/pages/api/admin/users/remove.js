import {
    serverDatabases,
    serverUsers,
    serverTeams,
    isAppwriteConfigured,
    isNotFound,
    DB_ID,
    COLLECTIONS,
    TEAM_ID,
    Query,
} from '../../../../lib/server-appwrite.js';
import { requireEditor, json } from '../../../../lib/server-api.js';

export const prerender = false;

async function listAllMemberships(queries = []) {
    const memberships = [];
    let offset = 0;
    let total = Infinity;
    while (offset < total) {
        const response = await serverTeams.listMemberships({
            teamId: TEAM_ID,
            queries: [...queries, Query.limit(100), Query.offset(offset)],
        });
        const page = response.memberships || [];
        memberships.push(...page);
        total = Number(response.total ?? memberships.length);
        if (page.length === 0) break;
        offset += page.length;
    }
    return memberships;
}

async function deleteMembershipsFor(userId, email) {
    const matches = new Map();
    if (userId) {
        const byUser = await serverTeams.listMemberships({
            teamId: TEAM_ID,
            queries: [Query.equal('userId', userId), Query.limit(100)],
        }).catch(() => ({ memberships: [] }));
        for (const m of byUser.memberships || []) matches.set(m.$id, m);
    }
    if (email) {
        const byEmail = await serverTeams.listMemberships({
            teamId: TEAM_ID,
            queries: [Query.equal('userEmail', email), Query.limit(100)],
        }).catch(() => ({ memberships: [] }));
        for (const m of byEmail.memberships || []) matches.set(m.$id, m);
    }
    if (matches.size === 0 && (userId || email)) {
        const all = await listAllMemberships().catch(() => []);
        for (const m of all) {
            if ((userId && m.userId === userId) || (email && String(m.userEmail || '').toLowerCase() === email)) {
                matches.set(m.$id, m);
            }
        }
    }
    for (const membershipId of matches.keys()) {
        try {
            await serverTeams.deleteMembership({ teamId: TEAM_ID, membershipId });
        } catch (error) {
            console.warn('[USERS-REMOVE] deleteMembership failed:', membershipId, error?.message || error);
        }
    }
}

async function deleteInvitesFor(email) {
    if (!email) return;
    const invites = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.INVITES, [
        Query.equal('email', email),
        Query.limit(100),
    ]).catch(() => ({ documents: [] }));
    for (const invite of invites.documents || []) {
        try {
            await serverDatabases.deleteDocument(DB_ID, COLLECTIONS.INVITES, invite.$id);
        } catch (error) {
            if (!isNotFound(error)) console.warn('[USERS-REMOVE] deleteInvite failed:', error?.message || error);
        }
    }
}

const removeHandler = async ({ request }) => {
    if (!isAppwriteConfigured) {
        return json({ message: 'User service is not configured.' }, 503);
    }

    let actor;
    try {
        actor = await requireEditor(request, ['superadmin']);
    } catch (error) {
        return json({ message: error.status === 403 ? 'Forbidden' : 'Unauthorized' }, error.status || 401);
    }

    let body;
    try {
        body = await request.json();
    } catch (error) {
        return json({ message: 'Invalid JSON body.' }, 400);
    }

    const id = typeof body?.id === 'string' ? body.id : '';
    const kind = body?.kind === 'invite' ? 'invite' : body?.kind === 'profile' ? 'profile' : '';
    if (!id) return json({ message: 'id is required.' }, 400);

    try {
        let profile = null;
        let invite = null;

        if (kind !== 'invite') {
            try {
                profile = await serverDatabases.getDocument(DB_ID, COLLECTIONS.PROFILES, id);
            } catch (error) {
                if (!isNotFound(error)) throw error;
            }
        }
        if (!profile && kind !== 'profile') {
            try {
                invite = await serverDatabases.getDocument(DB_ID, COLLECTIONS.INVITES, id);
            } catch (error) {
                if (!isNotFound(error)) throw error;
            }
        }

        if (!profile && !invite) {
            return json({ message: 'Member not found.' }, 404);
        }

        if (profile) {
            if (profile.userId === actor.user.$id || String(profile.email || '').toLowerCase() === String(actor.user.email || '').toLowerCase()) {
                return json({ message: 'You cannot remove your own account.' }, 400);
            }

            const email = String(profile.email || '').toLowerCase();
            if (profile.userId) {
                try {
                    await serverUsers.deleteSessions(profile.userId);
                } catch (error) {
                    console.warn('[USERS-REMOVE] deleteSessions failed:', error?.message || error);
                }
                try {
                    await serverUsers.delete(profile.userId);
                } catch (error) {
                    console.warn('[USERS-REMOVE] deleteUser failed:', error?.message || error);
                }
            }

            await deleteMembershipsFor(profile.userId, email);

            try {
                await serverDatabases.deleteDocument(DB_ID, COLLECTIONS.PROFILES, profile.$id);
            } catch (error) {
                if (!isNotFound(error)) throw error;
            }

            await deleteInvitesFor(email);
            return json({ success: true, removed: 'profile', id: profile.$id });
        }

        const email = String(invite.email || '').toLowerCase();
        await serverDatabases.deleteDocument(DB_ID, COLLECTIONS.INVITES, invite.$id);
        await deleteMembershipsFor(null, email);
        return json({ success: true, removed: 'invite', id: invite.$id });
    } catch (error) {
        console.error('[USERS-REMOVE] Failed:', error?.message || error);
        return json({ message: error?.message || 'Failed to remove member.' }, 500);
    }
};

export const DELETE = removeHandler;
export const POST = removeHandler;
