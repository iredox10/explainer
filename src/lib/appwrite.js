import {
    Client,
    Account,
    TablesDB,
    Storage,
    Teams,
    Functions,
    Query,
    ID,
    Permission,
    Role,
    AppwriteException,
} from 'appwrite';
import { createDatabasesAdapter } from './tables-adapter.js';

const env = import.meta.env || {};

export const APPWRITE_ENDPOINT = (
    env.PUBLIC_APPWRITE_ENDPOINT || 'https://cloud.appwrite.io/v1'
).replace(/\/$/, '');
export const APPWRITE_PROJECT_ID = env.PUBLIC_APPWRITE_PROJECT_ID || '';
export const DB_ID = env.PUBLIC_APPWRITE_DATABASE_ID || 'vox_cms';
export const BUCKET_ID = env.PUBLIC_APPWRITE_BUCKET_ID || 'media';
export const TEAM_ID = env.PUBLIC_APPWRITE_TEAM_ID || 'editors';

export const client = new Client();

if (APPWRITE_PROJECT_ID) {
    client.setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJECT_ID);
} else {
    console.warn('[APPWRITE] Missing PUBLIC_APPWRITE_PROJECT_ID. Client not initialised.');
}

export const account = new Account(client);
export const tablesDB = new TablesDB(client);
export const databases = createDatabasesAdapter(tablesDB);
export const storage = new Storage(client);
export const teams = new Teams(client);
export const functions = new Functions(client);

export { Query, ID, Permission, Role, AppwriteException };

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

export function mediaUrl(url) {
    if (!url) return url;
    if (/^(https?:|data:|blob:)/i.test(url)) return url;
    if (url.startsWith('/')) return url;
    return `${APPWRITE_ENDPOINT}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function fileViewUrl(fileId) {
    if (!fileId) return '';
    return `${APPWRITE_ENDPOINT}/storage/buckets/${BUCKET_ID}/files/${fileId}/view?project=${APPWRITE_PROJECT_ID}`;
}

export function filePreviewUrl(fileId, width = 800, height) {
    if (!fileId) return '';
    const query = new URLSearchParams({
        project: APPWRITE_PROJECT_ID,
        width: String(width),
    });
    if (height) query.set('height', String(height));
    return `${APPWRITE_ENDPOINT}/storage/buckets/${BUCKET_ID}/files/${fileId}/preview?${query.toString()}`;
}

export function isNotFound(error) {
    return error?.code === 404 || error?.status === 404;
}

export function isConflict(error) {
    return error?.code === 409 || error?.status === 409;
}

/** Paginates through an Appwrite collection (Appwrite caps per-request limits). */
export async function listAllDocuments(collectionId, queries = [], pageSize = 100) {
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

/** Creates an Appwrite JWT for the signed-in user (used to authenticate API routes). */
export async function getJwt() {
    const jwt = await account.createJWT();
    return jwt.jwt;
}

export async function authFetch(path, options = {}) {
    const token = await getJwt();
    const headers = {
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`,
    };
    return fetch(path, { ...options, headers });
}
