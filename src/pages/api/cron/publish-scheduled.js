import {
    serverDatabases,
    serverEnv,
    isAppwriteConfigured,
    DB_ID,
    COLLECTIONS,
    Query,
} from '../../../lib/server-appwrite.js';
import { listAllDocuments } from '../../../lib/server-appwrite.js';

export const prerender = false;

async function runPublish() {
    if (!isAppwriteConfigured) {
        return new Response(JSON.stringify({ error: 'Appwrite is not configured' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    const stories = await listAllDocuments(serverDatabases, COLLECTIONS.STORIES, [
        Query.equal('workflow_status', 'scheduled'),
    ]);
    const now = Date.now();
    const due = stories.filter((story) => {
        if (!story.scheduledAt) return false;
        return new Date(story.scheduledAt).getTime() <= now;
    });

    let published = 0;
    for (const story of due) {
        await serverDatabases.updateDocument(DB_ID, COLLECTIONS.STORIES, story.$id, {
            status: 'Published',
            workflow_status: 'published',
            publishedAt: new Date().toISOString(),
        });
        published += 1;
    }

    return new Response(JSON.stringify({ success: true, published }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
    });
}

function authorized(request) {
    const secret = serverEnv('CRON_SECRET');
    if (!secret) return false;
    const header = request.headers.get('authorization') || '';
    return header === `Bearer ${secret}`;
}

export const GET = async ({ request }) => {
    if (!authorized(request)) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
        });
    }
    try {
        return await runPublish();
    } catch (error) {
        console.error('[CRON] publish-scheduled failed:', error?.message || error);
        return new Response(JSON.stringify({ error: 'Publish failed' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
        });
    }
};

export const POST = GET;
