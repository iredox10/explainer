import {
    serverDatabases,
    serverUsers,
    serverTeams,
    isAppwriteConfigured,
    DB_ID,
    COLLECTIONS,
    TEAM_ID,
    Query,
    ID,
} from '../../../lib/server-appwrite.js';
import { hashToken, json } from '../../../lib/server-api.js';
import { slugify, parseJSON } from '../../../lib/story-utils.js';

export const prerender = false;

const ROLES = ['superadmin', 'editor', 'staff_writer'];

export const POST = async ({ request }) => {
    if (!isAppwriteConfigured) {
        return json({ message: 'Invite service is not configured.' }, 503);
    }

    let body;
    try {
        body = await request.json();
    } catch (error) {
        return json({ message: 'Invalid JSON body.' }, 400);
    }

    const token = typeof body?.token === 'string' ? body.token : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';

    if (token.length < 10) return json({ message: 'Invitation token is invalid.' }, 400);
    if (password.length < 8) return json({ message: 'Password must be at least 8 characters.' }, 400);

    const tokenHash = hashToken(token);
    const inviteResponse = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.INVITES, [
        Query.equal('tokenHash', tokenHash),
        Query.limit(1),
    ]);
    const invite = inviteResponse.documents?.[0];
    if (!invite || invite.acceptedAt) {
        return json({ message: 'Invitation is invalid or has already been used.' }, 400);
    }
    if (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now()) {
        return json({ message: 'Invitation has expired.' }, 400);
    }

    const email = String(invite.email || '').trim().toLowerCase();
    const displayName = name || invite.name || email.split('@')[0];
    const role = ROLES.includes(invite.role) ? invite.role : 'staff_writer';
    const categories = parseJSON(invite.categories, []);

    try {
        const existing = await serverUsers.list([Query.equal('email', email)]);
        if (existing.users?.length) {
            return json({ message: 'An account with this email already exists.' }, 409);
        }

        const created = await serverUsers.create(ID.unique(), email, undefined, password, displayName);

        await serverDatabases.createDocument(DB_ID, COLLECTIONS.PROFILES, ID.unique(), {
            userId: created.$id,
            email,
            name: displayName,
            role,
            status: 'active',
            categories: JSON.stringify(Array.isArray(categories) ? categories : []),
        });

        try {
            await serverTeams.createMembership(
                TEAM_ID,
                [role],
                email,
                created.$id,
                undefined,
                undefined,
                displayName,
            );
        } catch (error) {
            console.warn('[ACCEPT-INVITE] Team membership failed:', error?.message || error);
        }

        try {
            const slug = slugify(displayName, 'author');
            const authorCheck = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.AUTHORS, [
                Query.equal('slug', slug),
                Query.limit(1),
            ]);
            if (!authorCheck.documents?.length) {
                await serverDatabases.createDocument(DB_ID, COLLECTIONS.AUTHORS, ID.unique(), {
                    name: displayName,
                    slug,
                    role: role.replace(/_/g, ' '),
                    email,
                    bio: '',
                });
            }
        } catch (error) {
            console.warn('[ACCEPT-INVITE] Author sync failed:', error?.message || error);
        }

        await serverDatabases.updateDocument(DB_ID, COLLECTIONS.INVITES, invite.$id, {
            acceptedAt: new Date().toISOString(),
        });

        return json({ success: true, user: { id: created.$id, email, name: displayName } }, 201);
    } catch (error) {
        console.error('[ACCEPT-INVITE] Failed:', error?.message || error);
        return json({ message: error?.message || 'Failed to complete onboarding.' }, 500);
    }
};
