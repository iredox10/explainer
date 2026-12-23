/**
 * Shared helpers for normalising documents between Appwrite and the UI.
 * Appwrite has no native JSON attribute type, so structured fields are stored
 * as JSON strings and parsed back into arrays/objects here.
 */

export const STORY_JSON_FIELDS = [
    'content',
    'scrollySections',
    'tags',
    'sources',
    'footnotes',
    'related',
    'seo',
    'revisionSnapshots',
    'version_log',
];

export function parseJSON(value, fallback) {
    if (value === null || value === undefined) return fallback;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    try {
        return JSON.parse(trimmed);
    } catch (error) {
        return fallback;
    }
}

export function toJSONString(value, fallback = '[]') {
    if (value === undefined) return undefined;
    if (value === null) return fallback;
    if (typeof value === 'string') return value;
    try {
        return JSON.stringify(value);
    } catch (error) {
        return fallback;
    }
}

export function toIsoDate(value) {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value.toISOString();
    }
    if (typeof value === 'string' || typeof value === 'number') {
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
    }
    return null;
}

export function slugify(value, fallback = 'item') {
    const slug = String(value || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 100);
    return slug || fallback;
}

export function uniqueSuffix() {
    return Math.random().toString(36).slice(2, 8);
}

/** Turns an Appwrite story document into the shape the UI and templates read. */
export function normalizeStoryDoc(doc) {
    if (!doc) return doc;

    const content = parseJSON(doc.content, []);
    const scrollySections = parseJSON(doc.scrollySections ?? doc.scrolly_sections, []);
    const tags = parseJSON(doc.tags, []);
    const sources = parseJSON(doc.sources, []);
    const footnotes = parseJSON(doc.footnotes, []);
    const related = parseJSON(doc.related, []);
    const seo = parseJSON(doc.seo, {});
    const revisionSnapshots = parseJSON(doc.revisionSnapshots ?? doc.revision_snapshots, []);
    const versionLog = parseJSON(doc.version_log ?? doc.versionLog, []);

    const workflowStatus = doc.workflow_status ?? doc.workflowStatus ?? 'draft';
    const authorId = doc.author_id ?? doc.authorId ?? null;
    const editorId = doc.editor_id ?? doc.editorId ?? null;
    const heroImage = doc.heroImage ?? doc.hero_image ?? '';
    const videoUrl = doc.videoUrl ?? doc.video_url ?? '';
    const leftVideoUrl = doc.leftVideoUrl ?? doc.left_video_url ?? '';
    const rightVideoUrl = doc.rightVideoUrl ?? doc.right_video_url ?? '';
    const ambientAudioUrl = doc.ambientAudioUrl ?? doc.ambient_audio_url ?? '';
    const readTime = doc.readTime ?? doc.read_time ?? '';
    const seriesSlug = doc.seriesSlug ?? doc.series_slug ?? '';
    const seriesPart = doc.seriesPart ?? doc.series_part ?? null;
    const isFeatured = doc.isFeatured ?? doc.is_featured ?? false;
    const lockedBy = doc.locked_by ?? doc.lockedBy ?? null;
    const lockedAt = doc.locked_at ?? doc.lockedAt ?? null;
    const publishedAt = doc.publishedAt ?? doc.published_at ?? null;
    const scheduledAt = doc.scheduledAt ?? doc.scheduled_at ?? null;

    return {
        ...doc,
        content,
        scrollySections,
        scrolly_sections: scrollySections,
        tags,
        sources,
        footnotes,
        related,
        seo,
        revisionSnapshots,
        revision_snapshots: revisionSnapshots,
        version_log: versionLog,
        versionLog,
        workflow_status: workflowStatus,
        workflowStatus,
        author_id: authorId,
        authorId,
        editor_id: editorId,
        editorId,
        heroImage,
        hero_image: heroImage,
        videoUrl,
        video_url: videoUrl,
        leftVideoUrl,
        left_video_url: leftVideoUrl,
        rightVideoUrl,
        right_video_url: rightVideoUrl,
        ambientAudioUrl,
        ambient_audio_url: ambientAudioUrl,
        readTime,
        read_time: readTime,
        seriesSlug,
        series_slug: seriesSlug,
        seriesPart,
        series_part: seriesPart,
        isFeatured,
        is_featured: isFeatured,
        locked_by: lockedBy,
        lockedBy,
        locked_at: lockedAt,
        lockedAt,
        publishedAt,
        published_at: publishedAt,
        scheduledAt,
        scheduled_at: scheduledAt,
    };
}

const STORY_ATTRIBUTES = [
    'headline',
    'subhead',
    'category',
    'author',
    'author_id',
    'editor_id',
    'role',
    'status',
    'workflow_status',
    'layout',
    'slug',
    'heroImage',
    'videoUrl',
    'leftVideoUrl',
    'rightVideoUrl',
    'ambientAudioUrl',
    'content',
    'scrollySections',
    'date',
    'readTime',
    'seriesSlug',
    'seriesPart',
    'isFeatured',
    'locked_by',
    'locked_at',
    'version_log',
    'tags',
    'sources',
    'footnotes',
    'related',
    'seo',
    'revisionSnapshots',
    'publishedAt',
    'scheduledAt',
];

/**
 * Maps a story payload (which may contain camelCase, snake_case or UI-only
 * fields) onto the Appwrite collection attributes.
 */
export function buildStoryAttributes(data = {}) {
    const out = {};
    const firstDefined = (...keys) => {
        for (const key of keys) {
            if (data[key] !== undefined) return data[key];
        }
        return undefined;
    };
    const set = (key, value) => {
        if (value !== undefined) out[key] = value;
    };

    set('headline', data.headline);
    set('subhead', firstDefined('subhead'));
    set('category', firstDefined('category'));
    set('author', firstDefined('author'));
    set('author_id', firstDefined('author_id', 'authorId'));
    set('editor_id', firstDefined('editor_id', 'editorId'));
    set('role', firstDefined('role'));
    set('status', firstDefined('status'));
    set('workflow_status', firstDefined('workflow_status', 'workflowStatus'));
    set('layout', firstDefined('layout'));
    set('slug', firstDefined('slug'));
    set('heroImage', firstDefined('heroImage', 'hero_image'));
    set('videoUrl', firstDefined('videoUrl', 'video_url'));
    set('leftVideoUrl', firstDefined('leftVideoUrl', 'left_video_url'));
    set('rightVideoUrl', firstDefined('rightVideoUrl', 'right_video_url'));
    set('ambientAudioUrl', firstDefined('ambientAudioUrl', 'ambient_audio_url'));
    set('date', firstDefined('date'));
    set('readTime', firstDefined('readTime', 'read_time'));
    set('seriesSlug', firstDefined('seriesSlug', 'series_slug'));
    set('isFeatured', firstDefined('isFeatured', 'is_featured'));
    set('locked_by', firstDefined('locked_by', 'lockedBy'));

    const content = firstDefined('content');
    if (content !== undefined) out.content = toJSONString(content, '[]');
    const scrolly = firstDefined('scrollySections', 'scrolly_sections');
    if (scrolly !== undefined) out.scrollySections = toJSONString(scrolly, '[]');
    const tags = firstDefined('tags');
    if (tags !== undefined) out.tags = toJSONString(tags, '[]');
    const sources = firstDefined('sources');
    if (sources !== undefined) out.sources = toJSONString(sources, '[]');
    const footnotes = firstDefined('footnotes');
    if (footnotes !== undefined) out.footnotes = toJSONString(footnotes, '[]');
    const related = firstDefined('related');
    if (related !== undefined) out.related = toJSONString(related, '[]');
    const seo = firstDefined('seo');
    if (seo !== undefined) out.seo = toJSONString(seo, '{}');
    const revisions = firstDefined('revisionSnapshots', 'revision_snapshots');
    if (revisions !== undefined) out.revisionSnapshots = toJSONString(revisions, '[]');
    const versionLog = firstDefined('version_log', 'versionLog');
    if (versionLog !== undefined) out.version_log = toJSONString(versionLog, '[]');

    const seriesPart = firstDefined('seriesPart', 'series_part');
    if (seriesPart !== undefined) {
        if (seriesPart === null || seriesPart === '') out.seriesPart = null;
        else {
            const parsed = Number(seriesPart);
            if (Number.isFinite(parsed)) out.seriesPart = Math.trunc(parsed);
        }
    }

    const publishedAt = firstDefined('publishedAt', 'published_at');
    if (publishedAt !== undefined) out.publishedAt = toIsoDate(publishedAt);
    const scheduledAt = firstDefined('scheduledAt', 'scheduled_at');
    if (scheduledAt !== undefined) out.scheduledAt = toIsoDate(scheduledAt);
    const lockedAt = firstDefined('locked_at', 'lockedAt');
    if (lockedAt !== undefined) out.locked_at = toIsoDate(lockedAt);

    // Drop keys that were not explicitly populated (firstDefined returns undefined).
    for (const key of Object.keys(out)) {
        if (out[key] === undefined) delete out[key];
    }
    // Guard against unknown keys ever reaching Appwrite.
    for (const key of Object.keys(out)) {
        if (!STORY_ATTRIBUTES.includes(key)) delete out[key];
    }
    return out;
}

export function normalizeMediaDoc(doc) {
    if (!doc) return doc;
    return {
        ...doc,
        tags: parseJSON(doc.tags, []),
        usage: parseJSON(doc.usage, []),
    };
}

export function normalizeProfileDoc(doc) {
    if (!doc) return doc;
    return {
        ...doc,
        categories: parseJSON(doc.categories, []),
    };
}

export function normalizeCommentDoc(doc) {
    if (!doc) return doc;
    return {
        ...doc,
        replies: parseJSON(doc.replies, []),
    };
}

export function normalizeActivityDoc(doc) {
    if (!doc) return doc;
    return {
        ...doc,
        details: parseJSON(doc.details, {}),
    };
}

export function normalizeInviteDoc(doc) {
    if (!doc) return doc;
    return {
        ...doc,
        categories: parseJSON(doc.categories, []),
    };
}
