import { createHash } from 'node:crypto';
import { Account } from 'node-appwrite';
import {
    createJwtClient,
    serverDatabases,
    serverEnv,
    DB_ID,
    COLLECTIONS,
    Query,
} from './server-appwrite.js';

export function hashToken(token) {
    return createHash('sha256').update(String(token)).digest('hex');
}

export function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

export async function authenticateRequest(request) {
    const header = request.headers.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) {
        const error = new Error('Unauthorized');
        error.status = 401;
        throw error;
    }

    const { client } = createJwtClient(token);
    const account = new Account(client);
    const user = await account.get();

    const response = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.PROFILES, [
        Query.equal('userId', user.$id),
        Query.limit(1),
    ]);
    const profile = response.documents?.[0] || null;
    return { user, profile };
}

export async function requireEditor(request, roles = ['editor', 'superadmin']) {
    const { user, profile } = await authenticateRequest(request);
    if (!profile || profile.status === 'suspended' || !roles.includes(profile.role)) {
        const error = new Error('Forbidden');
        error.status = 403;
        throw error;
    }
    return { user, profile };
}

export async function sendEmail({ to, subject, html, text }) {
    const apiKey = serverEnv('RESEND_API_KEY');
    const from = serverEnv('EMAIL_FROM', 'news@explainer.africa');

    if (!apiKey) {
        console.log(`[EMAIL:logged] to=${to} subject=${subject}`);
        return { success: true, logged: true };
    }

    try {
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ from, to: [to], subject, html, text }),
        });
        if (!response.ok) {
            const detail = await response.text().catch(() => '');
            console.error(`[EMAIL] Resend failed (${response.status}):`, detail);
            return { success: false };
        }
        return { success: true };
    } catch (error) {
        console.error('[EMAIL] Resend request failed:', error?.message || error);
        return { success: false };
    }
}
