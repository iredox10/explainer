import { Client, TablesDB, Storage, Users, Teams, Query, ID } from 'node-appwrite';
import { normalizeStoryDoc, slugify } from './story-utils.js';
import { createDatabasesAdapter } from './tables-adapter.js';

const runtimeEnv = typeof process !== 'undefined' ? process.env : {};
const metaEnv = import.meta.env || {};

export const APPWRITE_ENDPOINT = (
    runtimeEnv.APPWRITE_ENDPOINT ||
    runtimeEnv.PUBLIC_APPWRITE_ENDPOINT ||
    metaEnv.PUBLIC_APPWRITE_ENDPOINT ||
    'https://cloud.appwrite.io/v1'
).replace(/\/$/, '');
export const APPWRITE_PROJECT_ID =
    runtimeEnv.APPWRITE_PROJECT_ID ||
    runtimeEnv.PUBLIC_APPWRITE_PROJECT_ID ||
    metaEnv.PUBLIC_APPWRITE_PROJECT_ID ||
    '';
export const APPWRITE_API_KEY =
    runtimeEnv.APPWRITE_API_KEY || metaEnv.APPWRITE_API_KEY || '';
export const DB_ID =
    runtimeEnv.APPWRITE_DATABASE_ID ||
    runtimeEnv.PUBLIC_APPWRITE_DATABASE_ID ||
    metaEnv.APPWRITE_DATABASE_ID ||
    metaEnv.PUBLIC_APPWRITE_DATABASE_ID ||
    'vox_cms';
export const BUCKET_ID =
    runtimeEnv.APPWRITE_BUCKET_ID ||
    runtimeEnv.PUBLIC_APPWRITE_BUCKET_ID ||
    metaEnv.APPWRITE_BUCKET_ID ||
    metaEnv.PUBLIC_APPWRITE_BUCKET_ID ||
    'media';
export const TEAM_ID =
    runtimeEnv.APPWRITE_TEAM_ID ||
    runtimeEnv.PUBLIC_APPWRITE_TEAM_ID ||
    metaEnv.APPWRITE_TEAM_ID ||
    metaEnv.PUBLIC_APPWRITE_TEAM_ID ||
    'editors';

/** Reads server-only configuration from process.env or Astro/Vite's import.meta.env. */
export function serverEnv(name, fallback = '') {
    return runtimeEnv[name] || metaEnv[name] || fallback;
}

export const COLLECTIONS = {
    STORIES: 'stories',
    AUTHORS: 'authors',
    CATEGORIES: 'categories',
    PROFILES: 'profiles',
    INVITES: 'invites',
    CONFIGS: 'configs',
    MEDIA: 'media',
    SUBSCRIBERS: 'subscribers',
    CAMPAIGNS: 'campaigns',
    ANALYTICS: 'analytics',
    SCROLL_DEPTH: 'scroll_depth',
    COMMENTS: 'comments',
    ACTIVITY: 'activity_log',
    NOTIFICATIONS: 'notifications',
    ASSIGNMENTS: 'assignments',
};

export const SETTINGS_DOCUMENT_ID = 'site';

export const isAppwriteConfigured = Boolean(APPWRITE_PROJECT_ID && APPWRITE_API_KEY);

export const serverClient = new Client();
if (isAppwriteConfigured) {
    serverClient.setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID).setKey(APPWRITE_API_KEY);
} else {
    console.warn('[SERVER-APPWRITE] Missing APPWRITE_PROJECT_ID or APPWRITE_API_KEY. SSR data calls will use fallbacks.');
}

export const serverTablesDB = new TablesDB(serverClient);
export const serverDatabases = createDatabasesAdapter(serverTablesDB);
export const serverStorage = new Storage(serverClient);
export const serverUsers = new Users(serverClient);
export const serverTeams = new Teams(serverClient);

/** Builds a node-appwrite client authenticated with a user JWT (for API routes). */
export function createJwtClient(jwt) {
    const client = new Client()
        .setEndpoint(APPWRITE_ENDPOINT)
        .setProject(APPWRITE_PROJECT_ID)
        .setJWT(jwt);
    const tablesDB = new TablesDB(client);
    return { client, tablesDB, databases: createDatabasesAdapter(tablesDB), users: new Users(client) };
}

export function isNotFound(error) {
    return error?.code === 404 || error?.status === 404;
}

export function isConflict(error) {
    return error?.code === 409 || error?.status === 409;
}

export async function listAllDocuments(databases, collectionId, queries = [], pageSize = 100) {
    const documents = [];
    let offset = 0;
    let total = Infinity;

    while (offset < total) {
        const response = await databases.listDocuments(DB_ID, collectionId, [
            ...queries,
            Query.limit(pageSize),
            Query.offset(offset),
        ]);
        const page = response.documents || [];
        documents.push(...page);
        total = Number(response.total ?? documents.length);
        if (page.length === 0) break;
        offset += page.length;
    }

    return documents;
}

function configured() {
    return isAppwriteConfigured;
}

export const serverStoryService = {
    async getStoryById(id) {
        if (!configured()) return null;
        try {
            const doc = await serverDatabases.getDocument(DB_ID, COLLECTIONS.STORIES, id);
            return normalizeStoryDoc(doc);
        } catch (error) {
            if (!isNotFound(error)) console.error('[SERVER-APPWRITE] getStoryById failed:', error?.message || error);
            return null;
        }
    },

    async getPreviewStoryById(id) {
        if (!configured()) return null;
        try {
            const doc = await serverDatabases.getDocument(DB_ID, COLLECTIONS.STORIES, id);
            return normalizeStoryDoc(doc);
        } catch (error) {
            if (isNotFound(error)) {
                try {
                    const response = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.STORIES, [
                        Query.equal('slug', id),
                        Query.limit(1),
                    ]);
                    const doc = response.documents?.[0];
                    return doc ? normalizeStoryDoc(doc) : null;
                } catch (slugError) {
                    console.error('[SERVER-APPWRITE] getPreviewStoryById slug lookup failed:', slugError?.message || slugError);
                    return null;
                }
            }
            console.error('[SERVER-APPWRITE] getPreviewStoryById failed:', error?.message || error);
            return null;
        }
    },

    async getStoryBySlug(slug) {
        if (!configured()) return null;
        try {
            const response = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.STORIES, [
                Query.equal('slug', slug),
                Query.limit(1),
            ]);
            const doc = response.documents?.[0];
            if (!doc) return null;
            if (doc.status !== 'Published') return null;
            if (doc.publishedAt && new Date(doc.publishedAt).getTime() > Date.now()) return null;
            return normalizeStoryDoc(doc);
        } catch (error) {
            console.error('[SERVER-APPWRITE] getStoryBySlug failed:', error?.message || error);
            return null;
        }
    },

    async getPublishedStories() {
        if (!configured()) return [];
        try {
            const documents = await listAllDocuments(serverDatabases, COLLECTIONS.STORIES, [
                Query.equal('status', 'Published'),
                Query.orderDesc('publishedAt'),
            ]);
            const now = Date.now();
            return documents
                .filter((doc) => !doc.publishedAt || new Date(doc.publishedAt).getTime() <= now)
                .map(normalizeStoryDoc);
        } catch (error) {
            console.error('[SERVER-APPWRITE] getPublishedStories failed:', error?.message || error);
            return [];
        }
    },

    async searchStories(queryText) {
        if (!configured()) return [];
        try {
            const stories = await this.getPublishedStories();
            const needle = String(queryText || '').toLowerCase();
            return stories
                .filter(
                    (story) =>
                        (story.headline || '').toLowerCase().includes(needle) ||
                        (story.subhead || '').toLowerCase().includes(needle),
                )
                .slice(0, 10);
        } catch (error) {
            console.error('[SERVER-APPWRITE] searchStories failed:', error?.message || error);
            return [];
        }
    },

    async getAllStories() {
        if (!configured()) return [];
        try {
            const documents = await listAllDocuments(serverDatabases, COLLECTIONS.STORIES, [
                Query.orderDesc('$createdAt'),
            ]);
            return documents.map(normalizeStoryDoc);
        } catch (error) {
            console.error('[SERVER-APPWRITE] getAllStories failed:', error?.message || error);
            return [];
        }
    },

    calculateReadTime(content) {
        try {
            const blocks = typeof content === 'string' ? JSON.parse(content) : content;
            if (!Array.isArray(blocks)) return 1;
            const text = blocks.map((block) => block.text || '').join(' ');
            const wordsPerMinute = 225;
            const words = text.trim().split(/\s+/).filter(Boolean).length;
            return Math.ceil(words / wordsPerMinute) || 1;
        } catch (error) {
            return 1;
        }
    },
};

let settingsCache = null;
let settingsFetchedAt = 0;
const SETTINGS_TTL = 5 * 1000;

export const serverAdminService = {
    async getSettings() {
        const now = Date.now();
        if (settingsCache && now - settingsFetchedAt < SETTINGS_TTL) {
            return settingsCache;
        }

        if (!configured()) {
            return {
                site_name: 'Explainer',
                maintenance_mode: false,
                breaking_news_active: false,
                breaking_news_text: '',
            };
        }

        try {
            const doc = await serverDatabases.getDocument(DB_ID, COLLECTIONS.CONFIGS, SETTINGS_DOCUMENT_ID);
            settingsCache = doc;
            settingsFetchedAt = now;
            return doc;
        } catch (error) {
            if (!isNotFound(error)) {
                console.error('[SERVER-APPWRITE] getSettings failed:', error?.message || error);
            }
            if (settingsCache) return settingsCache;
            return {
                site_name: 'Explainer',
                maintenance_mode: false,
                breaking_news_active: false,
                breaking_news_text: '',
            };
        }
    },
};

let categoriesCache = null;
let categoriesFetchedAt = 0;
const CATEGORIES_TTL = 60 * 1000;

export const serverCategoryService = {
    async getCategories() {
        const now = Date.now();
        if (categoriesCache && now - categoriesFetchedAt < CATEGORIES_TTL) {
            return categoriesCache;
        }
        if (!configured()) return [];

        try {
            const categories = await listAllDocuments(serverDatabases, COLLECTIONS.CATEGORIES, [
                Query.orderAsc('name'),
            ]);
            if (categories.length > 0) {
                categoriesCache = categories;
                categoriesFetchedAt = now;
                return categories;
            }
            if (categoriesCache) return categoriesCache;
            return categories;
        } catch (error) {
            console.error('[SERVER-APPWRITE] getCategories failed:', error?.message || error);
            if (categoriesCache) return categoriesCache;
            return [];
        }
    },

    async getCategoryBySlug(slug) {
        if (!configured()) return null;
        try {
            const response = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.CATEGORIES, [
                Query.equal('slug', slug),
                Query.limit(1),
            ]);
            return response.documents?.[0] || null;
        } catch (error) {
            console.error('[SERVER-APPWRITE] getCategoryBySlug failed:', error?.message || error);
            return null;
        }
    },
};

let authorsCache = null;
let authorsFetchedAt = 0;
const AUTHORS_TTL = 60 * 1000;

export const serverAuthorService = {
    async getAuthors() {
        const now = Date.now();
        if (authorsCache && now - authorsFetchedAt < AUTHORS_TTL) {
            return authorsCache;
        }
        if (!configured()) return [];

        try {
            const authors = await listAllDocuments(serverDatabases, COLLECTIONS.AUTHORS, [
                Query.orderAsc('name'),
            ]);
            if (authors.length > 0) {
                authorsCache = authors;
                authorsFetchedAt = now;
                return authors;
            }
            if (authorsCache) return authorsCache;
            return authors;
        } catch (error) {
            console.error('[SERVER-APPWRITE] getAuthors failed:', error?.message || error);
            if (authorsCache) return authorsCache;
            return [];
        }
    },

    async getAuthorBySlug(slug) {
        if (!configured()) return null;
        try {
            const response = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.AUTHORS, [
                Query.equal('slug', slug),
                Query.limit(1),
            ]);
            return response.documents?.[0] || null;
        } catch (error) {
            console.error('[SERVER-APPWRITE] getAuthorBySlug failed:', error?.message || error);
            return null;
        }
    },
};

export const serverNewsletterService = {
    async subscribe(email) {
        if (!configured()) {
            throw new Error('Appwrite server client is not configured');
        }
        const normalized = String(email || '').trim().toLowerCase();
        const existing = await serverDatabases.listDocuments(DB_ID, COLLECTIONS.SUBSCRIBERS, [
            Query.equal('email', normalized),
            Query.limit(1),
        ]);
        if (existing.documents?.length) {
            const error = new Error('You are already subscribed!');
            error.status = 409;
            throw error;
        }
        try {
            return await serverDatabases.createDocument(DB_ID, COLLECTIONS.SUBSCRIBERS, ID.unique(), {
                email: normalized,
                status: 'active',
                subscribedAt: new Date().toISOString(),
            });
        } catch (error) {
            if (isConflict(error)) {
                const conflict = new Error('You are already subscribed!');
                conflict.status = 409;
                throw conflict;
            }
            throw error;
        }
    },
};

export const serverAuthors = {
    slugify,
};

export { Query, ID };
