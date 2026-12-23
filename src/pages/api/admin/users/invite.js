import { randomBytes } from 'node:crypto';
import {
    serverDatabases,
    serverUsers,
    serverEnv,
    isAppwriteConfigured,
    DB_ID,
    COLLECTIONS,
    Query,
    ID,
} from '../../../../lib/server-appwrite.js';
import { requireEditor, hashToken, sendEmail, json } from '../../../../lib/server-api.js';
import { slugify, parseJSON } from '../../../../lib/story-utils.js';

export const prerender = false;

const ROLES = ['superadmin', 'editor', 'staff_writer'];

export const POST = async ({ request }) => {
    if (!isAppwriteConfigured) {
        return json({ message: 'Invite service is not configured.' }, 503);
    }

    try {
        await requireEditor(request, ['superadmin']);
    } catch (error) {
        return json({ message: error.status === 403 ? 'Forbidden' : 'Unauthorized' }, error.status || 401);
    }

    let body;
    try {
        body = await request.json();
    } catch (error) {
        return json({ message: 'Invalid JSON body.' }, 400);
    }

    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const role = ROLES.includes(body?.role) ? body.role : 'staff_writer';
    const categories = Array.isArray(body?.categories) ? body.categories.map(String) : [];

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ message: 'A valid email address is required.' }, 400);
    }
    if (!name) {
        return json({ message: 'Name is required.' }, 400);
    }

    try {
        const existingUsers = await serverUsers.list([Query.equal('email', email)]);
        if (existingUsers.users?.length) {
            return json({ message: 'A user with this email already exists.' }, 409);
        }
        const existingProfiles = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.PROFILES, [
            Query.equal('email', email),
            Query.limit(1),
        ]);
        if (existingProfiles.documents?.length) {
            return json({ message: 'A user with this email already exists.' }, 409);
        }

        const token = randomBytes(32).toString('hex');
        const tokenHash = hashToken(token);
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

        const invite = await serverDatabases.createDocument(DB_ID, COLLECTIONS.INVITES, ID.unique(), {
            email,
            name,
            role,
            categories: JSON.stringify(categories),
            tokenHash,
            expiresAt,
        });

        const frontendUrl = (serverEnv('FRONTEND_URL') || new URL(request.url).origin).replace(/\/$/, '');
        const url = `${frontendUrl}/admin/login?inviteToken=${token}`;
        await sendEmail({
            to: email,
            subject: 'You are invited to the Explainer newsroom',
            html: `<p>Hi ${name},</p><p>You have been invited to write and edit for Explainer as <strong>${role.replace(/_/g, ' ')}</strong>. Choose a password to activate your account.</p><p><a href="${url}">Accept invitation</a></p>`,
            text: `Accept your Explainer invitation: ${url}`,
        });

        return json({ success: true, invite }, 201);
    } catch (error) {
        console.error('[USERS-INVITE] Failed:', error?.message || error);
        return json({ message: error?.message || 'Failed to create invitation.' }, 500);
    }
};
