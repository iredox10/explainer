import {
    serverDatabases,
    isAppwriteConfigured,
    DB_ID,
    COLLECTIONS,
    Query,
    ID,
} from '../../lib/server-appwrite.js';
import { slugify, uniqueSuffix } from '../../lib/story-utils.js';

export const prerender = false;

const MAX_CONTENT_BYTES = 200 * 1024;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const submissionsByIp = new Map();

function clientIp(request) {
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0].trim();
    return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function hitRateLimit(ip) {
    const now = Date.now();
    const cutoff = now - RATE_LIMIT_WINDOW_MS;
    const recent = (submissionsByIp.get(ip) || []).filter((stamp) => stamp > cutoff);
    if (recent.length >= RATE_LIMIT_MAX) {
        submissionsByIp.set(ip, recent);
        return Math.max(Math.ceil((recent[0] + RATE_LIMIT_WINDOW_MS - now) / 1000), 1);
    }
    recent.push(now);
    submissionsByIp.set(ip, recent);
    if (submissionsByIp.size > 5000) {
        for (const [key, stamps] of submissionsByIp) {
            if (stamps.every((stamp) => stamp <= cutoff)) submissionsByIp.delete(key);
        }
    }
    return null;
}

function parseContent(value) {
    if (value === undefined) return [];
    if (Array.isArray(value)) return value;
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : null;
    } catch (error) {
        return null;
    }
}

async function uniqueSlug(headline) {
    const base = slugify(headline, 'submission');
    const response = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.STORIES, [
        Query.equal('slug', base),
        Query.limit(1),
    ]);
    return response.documents?.length ? `${base}-${uniqueSuffix()}` : base;
}

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

export const POST = async ({ request }) => {
    if (!isAppwriteConfigured) {
        return json({ error: 'Submission service is not configured.' }, 503);
    }

    const retryAfter = hitRateLimit(clientIp(request));
    if (retryAfter !== null) {
        return new Response(
            JSON.stringify({ error: 'Too many submissions. Please try again later.', retryAfter }),
            {
                status: 429,
                headers: { 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) },
            },
        );
    }

    let body;
    try {
        body = await request.json();
    } catch (error) {
        return json({ error: 'Invalid JSON body.' }, 400);
    }

    const headline = typeof body?.headline === 'string' ? body.headline.trim() : '';
    const author = typeof body?.author === 'string' ? body.author.trim() : '';
    const authorEmail = typeof body?.authorEmail === 'string' ? body.authorEmail.trim().toLowerCase() : '';
    const subhead = typeof body?.subhead === 'string' ? body.subhead.trim() : '';
    const category = typeof body?.category === 'string' && body.category.trim() ? body.category.trim() : 'Guest Submission';
    const heroImage = typeof body?.heroImage === 'string' ? body.heroImage.trim() : '';

    if (!headline || headline.length > 300) {
        return json({ error: 'headline: is required and must be under 300 characters' }, 400);
    }
    if (!author || author.length > 160) {
        return json({ error: 'author: is required and must be under 160 characters' }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authorEmail)) {
        return json({ error: 'authorEmail: must be a valid email address' }, 400);
    }
    if (heroImage && !/^https?:\/\//i.test(heroImage)) {
        return json({ error: 'heroImage: must be a valid URL' }, 400);
    }

    const blocks = parseContent(body?.content);
    if (!blocks) {
        return json({ error: 'content must be an array of blocks or a JSON array string' }, 400);
    }
    if (Buffer.byteLength(JSON.stringify(blocks), 'utf8') > MAX_CONTENT_BYTES) {
        return json({ error: 'content exceeds the 200KB limit' }, 400);
    }

    try {
        const slug = await uniqueSlug(headline);
        const versionLog = [
            {
                action: 'Guest submission received',
                user: `${author} <${authorEmail}>`,
                timestamp: new Date().toISOString(),
            },
        ];
        const doc = await serverDatabases.createDocument(DB_ID, COLLECTIONS.STORIES, ID.unique(), {
            slug,
            headline,
            subhead,
            category,
            author,
            status: 'Pending Review',
            workflow_status: 'pending_review',
            layout: 'standard',
            heroImage,
            content: JSON.stringify(blocks),
            scrollySections: '[]',
            tags: '[]',
            sources: '[]',
            footnotes: '[]',
            related: '[]',
            seo: '{}',
            revisionSnapshots: '[]',
            version_log: JSON.stringify(versionLog),
            isFeatured: false,
        });

        return json({ success: true, id: doc.$id, slug: doc.slug }, 201);
    } catch (error) {
        console.error('[SUBMISSIONS] Failed to create submission:', error?.message || error);
        return json({ error: 'Failed to process submission. Please try again.' }, 500);
    }
};
