import {
    serverDatabases,
    serverTeams,
    isAppwriteConfigured,
    DB_ID,
    COLLECTIONS,
    TEAM_ID,
    Query,
} from '../../../../lib/server-appwrite.js';
import { requireEditor, json } from '../../../../lib/server-api.js';

export const prerender = false;

const ROLES = ['superadmin', 'editor', 'staff_writer'];

export const PATCH = async ({ request }) => {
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

    const profileId = typeof body?.profileId === 'string' ? body.profileId : '';
    const role = body?.role;
    if (!profileId) return json({ message: 'profileId is required.' }, 400);
    if (!ROLES.includes(role)) {
        return json({ message: `role must be one of: ${ROLES.join(', ')}.` }, 400);
    }

    try {
        const profile = await serverDatabases.getDocument(DB_ID, COLLECTIONS.PROFILES, profileId);
        if (profile.userId === actor.user.$id) {
            return json({ message: 'You cannot change your own role.' }, 400);
        }

        const updated = await serverDatabases.updateDocument(DB_ID, COLLECTIONS.PROFILES, profileId, {
            role,
        });

        try {
            const email = String(profile.email || '').toLowerCase();
            let memberships = [];
            if (profile.userId) {
                const byUser = await serverTeams.listMemberships({
                    teamId: TEAM_ID,
                    queries: [Query.equal('userId', profile.userId), Query.limit(100)],
                });
                memberships = byUser.memberships || [];
            }
            if (memberships.length === 0 && email) {
                const all = await serverTeams.listMemberships({ teamId: TEAM_ID, queries: [Query.limit(100)] });
                memberships = (all.memberships || []).filter(
                    (m) => String(m.userEmail || '').toLowerCase() === email,
                );
            }

            if (memberships.length > 0) {
                await serverTeams.updateMembership({
                    teamId: TEAM_ID,
                    membershipId: memberships[0].$id,
                    roles: [role],
                });
            } else if (profile.userId) {
                await serverTeams.createMembership({
                    teamId: TEAM_ID,
                    roles: [role],
                    email: profile.email,
                    userId: profile.userId,
                    name: profile.name,
                });
            }
        } catch (error) {
            console.warn('[USERS-ROLE] Team sync failed:', error?.message || error);
        }

        return json(updated);
    } catch (error) {
        console.error('[USERS-ROLE] Failed:', error?.message || error);
        return json({ message: error?.message || 'Failed to update member role.' }, 500);
    }
};
