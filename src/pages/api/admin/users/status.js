import {
    serverDatabases,
    serverUsers,
    isAppwriteConfigured,
    DB_ID,
    COLLECTIONS,
    Query,
} from '../../../../lib/server-appwrite.js';
import { requireEditor, json } from '../../../../lib/server-api.js';

export const prerender = false;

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
    const status = body?.status;
    if (!profileId) return json({ message: 'profileId is required.' }, 400);
    if (!['active', 'suspended'].includes(status)) {
        return json({ message: 'status must be active or suspended.' }, 400);
    }

    try {
        const profile = await serverDatabases.getDocument(DB_ID, COLLECTIONS.PROFILES, profileId);
        if (profile.userId === actor.user.$id) {
            return json({ message: 'You cannot change your own status.' }, 400);
        }

        const updated = await serverDatabases.updateDocument(DB_ID, COLLECTIONS.PROFILES, profileId, {
            status,
        });

        try {
            await serverUsers.updateStatus(profile.userId, status !== 'suspended');
            if (status === 'suspended') {
                await serverUsers.deleteSessions(profile.userId);
            }
        } catch (error) {
            console.warn('[USERS-STATUS] Auth update failed:', error?.message || error);
        }

        return json(updated);
    } catch (error) {
        console.error('[USERS-STATUS] Failed:', error?.message || error);
        return json({ message: error?.message || 'Failed to update profile status.' }, 500);
    }
};
