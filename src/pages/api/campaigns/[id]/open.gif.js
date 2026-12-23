import {
    serverDatabases,
    isAppwriteConfigured,
    DB_ID,
    COLLECTIONS,
} from '../../../../lib/server-appwrite.js';

export const prerender = false;

const PIXEL = Buffer.from(
    'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
    'base64',
);

export const GET = async ({ params }) => {
    if (isAppwriteConfigured) {
        try {
            const campaign = await serverDatabases.getDocument(DB_ID, COLLECTIONS.CAMPAIGNS, params.id);
            await serverDatabases.updateDocument(DB_ID, COLLECTIONS.CAMPAIGNS, params.id, {
                openCount: (campaign.openCount || 0) + 1,
            });
        } catch (error) {
            console.warn('[CAMPAIGNS] Open tracking failed:', error?.message || error);
        }
    }

    return new Response(PIXEL, {
        status: 200,
        headers: {
            'Content-Type': 'image/gif',
            'Cache-Control': 'no-store',
        },
    });
};
