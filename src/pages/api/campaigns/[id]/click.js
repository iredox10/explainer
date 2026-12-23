import {
    serverDatabases,
    isAppwriteConfigured,
    DB_ID,
    COLLECTIONS,
} from '../../../../lib/server-appwrite.js';

export const prerender = false;

export const GET = async ({ params, url }) => {
    if (isAppwriteConfigured) {
        try {
            const campaign = await serverDatabases.getDocument(DB_ID, COLLECTIONS.CAMPAIGNS, params.id);
            await serverDatabases.updateDocument(DB_ID, COLLECTIONS.CAMPAIGNS, params.id, {
                clickCount: (campaign.clickCount || 0) + 1,
            });
        } catch (error) {
            console.warn('[CAMPAIGNS] Click tracking failed:', error?.message || error);
        }
    }

    const target = url.searchParams.get('url');
    if (target && /^https?:\/\//i.test(target)) {
        return new Response(null, { status: 302, headers: { Location: target } });
    }
    return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
    });
};
