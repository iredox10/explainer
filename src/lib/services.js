import {
    account,
    databases,
    storage,
    DB_ID,
    COLLECTIONS,
    SETTINGS_DOCUMENT_ID,
    Query,
    ID,
    isNotFound,
    listAllDocuments,
    authFetch,
} from './appwrite';
import {
    normalizeStoryDoc,
    buildStoryAttributes,
    slugify,
    uniqueSuffix,
    parseJSON,
    normalizeProfileDoc,
    normalizeInviteDoc,
    toJSONString,
} from './story-utils';
import { mediaService } from './media';

export { analyticsService, useAnalytics } from './readerMetrics';
export { mediaService, useImageOptimizer } from './media';
export { emailService, emailTemplates } from './email';
export { commentService, assignmentService, notificationService, activityService, activityTypes } from './collaboration';
export { seoService, useSeoChecklist } from './seo';

const LOCK_TTL_MS = 15 * 60 * 1000;
const USER_KEY = 'explainer_admin_user';

function currentUser() {
    if (typeof window === 'undefined') return {};
    try {
        return JSON.parse(window.localStorage.getItem(USER_KEY) || '{}');
    } catch (error) {
        return {};
    }
}

function assertActiveUser() {
    const user = currentUser();
    if (user.status === 'suspended') {
        throw new Error('Access Revoked: Your account is suspended and cannot perform this action.');
    }
}

async function countDocuments(collectionId, queries = []) {
    const response = await databases.listDocuments(DB_ID, collectionId, [...queries, Query.limit(1)]);
    return Number(response.total ?? 0);
}

function sanitizeStoryAttributes(attrs) {
    const datetimeKeys = new Set(['publishedAt', 'scheduledAt', 'locked_at']);
    const numericKeys = new Set(['seriesPart']);
    const booleanKeys = new Set(['isFeatured']);
    const clean = { ...attrs };
    for (const [key, value] of Object.entries(clean)) {
        if (value === undefined) {
            delete clean[key];
            continue;
        }
        if (datetimeKeys.has(key) || numericKeys.has(key) || booleanKeys.has(key)) continue;
        if (value === null) clean[key] = '';
    }
    return clean;
}

async function uniqueStorySlug(base, excludeId) {
    let candidate = slugify(base, 'story');
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const response = await databases.listDocuments(DB_ID, COLLECTIONS.STORIES, [
            Query.equal('slug', candidate),
            Query.limit(1),
        ]);
        const existing = response.documents?.[0];
        if (!existing || existing.$id === excludeId) return candidate;
        candidate = `${slugify(base, 'story')}-${uniqueSuffix()}`;
    }
    return candidate;
}

async function ensureCategory(category) {
    if (!category || typeof category !== 'string' || !category.trim()) return;
    try {
        const slug = slugify(category, 'category');
        const response = await databases.listDocuments(DB_ID, COLLECTIONS.CATEGORIES, [
            Query.equal('slug', slug),
            Query.limit(1),
        ]);
        if (response.documents?.length) return;
        await databases.createDocument(DB_ID, COLLECTIONS.CATEGORIES, ID.unique(), {
            name: category.trim(),
            slug,
            description: '',
            color: '#FAFF00',
        });
    } catch (error) {
        console.warn('Could not sync category record:', error?.message || error);
    }
}

async function ensureAuthor(author) {
    if (!author || typeof author !== 'string' || !author.trim()) return;
    try {
        const slug = slugify(author, 'author');
        const response = await databases.listDocuments(DB_ID, COLLECTIONS.AUTHORS, [
            Query.equal('slug', slug),
            Query.limit(1),
        ]);
        if (response.documents?.length) return;
        await databases.createDocument(DB_ID, COLLECTIONS.AUTHORS, ID.unique(), {
            name: author.trim(),
            slug,
            role: 'Contributor',
            email: '',
            bio: '',
        });
    } catch (error) {
        console.warn('Could not sync author record:', error?.message || error);
    }
}

export const storyService = {
    async uploadImage(file) {
        const uploaded = await mediaService.uploadMedia(file);
        return uploaded.url;
    },

    async getAllStories() {
        try {
            const documents = await listAllDocuments(COLLECTIONS.STORIES, [Query.orderDesc('$createdAt')]);
            return documents.map(normalizeStoryDoc);
        } catch (error) {
            console.error('Error fetching all stories:', error);
            return [];
        }
    },

    async getPublishedStories() {
        try {
            const documents = await listAllDocuments(COLLECTIONS.STORIES, [
                Query.equal('status', 'Published'),
                Query.orderDesc('publishedAt'),
            ]);
            const now = Date.now();
            return documents
                .filter((doc) => {
                    if (!doc.publishedAt) return true;
                    return new Date(doc.publishedAt).getTime() <= now;
                })
                .map(normalizeStoryDoc);
        } catch (error) {
            console.error('Error fetching published stories:', error);
            return [];
        }
    },

    async getStoryBySlug(slug) {
        try {
            const response = await databases.listDocuments(DB_ID, COLLECTIONS.STORIES, [
                Query.equal('slug', slug),
                Query.limit(1),
            ]);
            const doc = response.documents?.[0];
            if (!doc) return null;
            if (doc.status !== 'Published') return null;
            if (doc.publishedAt && new Date(doc.publishedAt).getTime() > Date.now()) return null;
            return normalizeStoryDoc(doc);
        } catch (error) {
            console.error('Error fetching story by slug:', error);
            return null;
        }
    },

    async getStoryById(id) {
        try {
            const doc = await databases.getDocument(DB_ID, COLLECTIONS.STORIES, id);
            return normalizeStoryDoc(doc);
        } catch (error) {
            if (!isNotFound(error)) console.error('Error fetching story:', error);
            return null;
        }
    },

    async lockStory(id) {
        assertActiveUser();
        try {
            const user = currentUser();
            const doc = await databases.getDocument(DB_ID, COLLECTIONS.STORIES, id);
            const lockedAt = doc.locked_at ? new Date(doc.locked_at).getTime() : 0;
            const isStale = !lockedAt || Date.now() - lockedAt > LOCK_TTL_MS;
            if (doc.locked_by && doc.locked_by !== user.id && !isStale) {
                const error = new Error('This story is currently being edited by another team member.');
                error.status = 409;
                throw error;
            }
            const updated = await databases.updateDocument(DB_ID, COLLECTIONS.STORIES, id, {
                locked_by: user.id || null,
                locked_at: new Date().toISOString(),
            });
            return normalizeStoryDoc(updated);
        } catch (error) {
            console.error('Error locking story:', error);
            throw error;
        }
    },

    async unlockStory(id) {
        assertActiveUser();
        try {
            const updated = await databases.updateDocument(DB_ID, COLLECTIONS.STORIES, id, {
                locked_by: null,
                locked_at: null,
            });
            return normalizeStoryDoc(updated);
        } catch (error) {
            console.error('Error unlocking story:', error);
            throw error;
        }
    },

    async saveStory(id, data) {
        assertActiveUser();

        try {
            const isNew = id === 'new-story' || !id;
            const attrs = sanitizeStoryAttributes(buildStoryAttributes(data));

            if (isNew) {
                if (!attrs.headline) throw new Error('headline is required');
                attrs.slug = await uniqueStorySlug(attrs.slug || attrs.headline);
                attrs.status = attrs.status || 'Draft';
                attrs.workflow_status = attrs.workflow_status || 'draft';
                attrs.layout = attrs.layout || 'standard';
                if ((attrs.status === 'Published' || attrs.workflow_status === 'published') && !attrs.publishedAt) {
                    attrs.publishedAt = new Date().toISOString();
                }
                const doc = await databases.createDocument(DB_ID, COLLECTIONS.STORIES, ID.unique(), attrs);
                await Promise.all([ensureCategory(attrs.category), ensureAuthor(attrs.author)]);
                return normalizeStoryDoc(doc);
            }

            if ((attrs.status === 'Published' || attrs.workflow_status === 'published') && !attrs.publishedAt) {
                attrs.publishedAt = new Date().toISOString();
            }
            if (attrs.workflow_status === 'published' && attrs.status === undefined) {
                attrs.status = 'Published';
            }

            const doc = await databases.updateDocument(DB_ID, COLLECTIONS.STORIES, id, attrs);
            await Promise.all([ensureCategory(attrs.category), ensureAuthor(attrs.author)]);
            return normalizeStoryDoc(doc);
        } catch (error) {
            console.error('Error saving story:', error);
            throw error;
        }
    },

    async deleteStory(id) {
        assertActiveUser();
        try {
            await databases.deleteDocument(DB_ID, COLLECTIONS.STORIES, id);
            return true;
        } catch (error) {
            console.error('Error deleting story:', error);
            return false;
        }
    },

    async searchAllStories(queryText) {
        try {
            const documents = await listAllDocuments(COLLECTIONS.STORIES, [Query.orderDesc('$createdAt')]);
            const needle = String(queryText || '').toLowerCase();
            return documents
                .filter(
                    (doc) =>
                        (doc.headline || '').toLowerCase().includes(needle) ||
                        (doc.subhead || '').toLowerCase().includes(needle),
                )
                .slice(0, 10)
                .map(normalizeStoryDoc);
        } catch (error) {
            console.error('Error searching all stories:', error);
            return [];
        }
    },

    async searchStories(queryText) {
        try {
            const documents = await listAllDocuments(COLLECTIONS.STORIES, [
                Query.equal('status', 'Published'),
                Query.orderDesc('publishedAt'),
            ]);
            const needle = String(queryText || '').toLowerCase();
            return documents
                .filter(
                    (doc) =>
                        (doc.headline || '').toLowerCase().includes(needle) ||
                        (doc.subhead || '').toLowerCase().includes(needle),
                )
                .slice(0, 5)
                .map(normalizeStoryDoc);
        } catch (error) {
            console.error('Error searching stories:', error);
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

export const categoryService = {
    async getCategoriesCount() {
        try {
            return await countDocuments(COLLECTIONS.CATEGORIES);
        } catch (error) {
            console.error('Error fetching category count:', error);
            return 0;
        }
    },

    async getCategories() {
        try {
            return await listAllDocuments(COLLECTIONS.CATEGORIES, [Query.orderAsc('name')]);
        } catch (error) {
            console.error('Error fetching categories:', error);
            return [];
        }
    },

    async saveCategory(id, data) {
        try {
            const payload = {
                name: data.name,
                slug: data.slug || slugify(data.name, 'category'),
                description: data.description ?? '',
                color: data.color || '#000000',
            };
            if (!id) {
                return await databases.createDocument(DB_ID, COLLECTIONS.CATEGORIES, ID.unique(), payload);
            }
            return await databases.updateDocument(DB_ID, COLLECTIONS.CATEGORIES, id, payload);
        } catch (error) {
            console.error('Error saving category:', error);
            throw error;
        }
    },

    async deleteCategory(id) {
        try {
            await databases.deleteDocument(DB_ID, COLLECTIONS.CATEGORIES, id);
            return true;
        } catch (error) {
            console.error('Error deleting category:', error);
            return false;
        }
    },
};

export const authorService = {
    async getAuthorsCount() {
        try {
            return await countDocuments(COLLECTIONS.AUTHORS);
        } catch (error) {
            console.error('Error fetching author count:', error);
            return 0;
        }
    },

    async getAuthors() {
        try {
            return await listAllDocuments(COLLECTIONS.AUTHORS, [Query.orderAsc('name')]);
        } catch (error) {
            console.error('Error fetching authors:', error);
            return [];
        }
    },

    async saveAuthor(id, data) {
        try {
            const payload = {
                name: data.name,
                role: data.role ?? '',
                email: data.email ?? '',
                bio: data.bio ?? '',
                slug: data.slug || slugify(data.name, 'author'),
            };
            if (data.imageUrl) payload.imageUrl = data.imageUrl;
            if (!id) {
                return await databases.createDocument(DB_ID, COLLECTIONS.AUTHORS, ID.unique(), payload);
            }
            return await databases.updateDocument(DB_ID, COLLECTIONS.AUTHORS, id, payload);
        } catch (error) {
            console.error('Error saving author:', error);
            throw error;
        }
    },

    async deleteAuthor(id) {
        try {
            await databases.deleteDocument(DB_ID, COLLECTIONS.AUTHORS, id);
            return true;
        } catch (error) {
            console.error('Error deleting author:', error);
            return false;
        }
    },
};

function membershipFromProfile(profile) {
    const normalized = normalizeProfileDoc(profile);
    const categories = normalized.categories || [];
    return {
        ...normalized,
        userId: normalized.userId,
        userName: normalized.name,
        userEmail: normalized.email,
        roles: [normalized.role, ...categories.map((category) => `s_${category}`)],
        status: normalized.status,
        kind: 'member',
    };
}

function membershipFromInvite(invite) {
    const normalized = normalizeInviteDoc(invite);
    const categories = normalized.categories || [];
    return {
        ...normalized,
        userId: null,
        userName: normalized.name,
        userEmail: normalized.email,
        roles: [normalized.role, ...categories.map((category) => `s_${category}`)],
        status: 'invited',
        kind: 'invite',
    };
}

export const teamService = {
    async getTeamMembers() {
        try {
            const [profiles, invites] = await Promise.all([
                listAllDocuments(COLLECTIONS.PROFILES, [Query.orderAsc('name')]),
                listAllDocuments(COLLECTIONS.INVITES),
            ]);
            const now = Date.now();
            const members = profiles.map(membershipFromProfile);
            const pendingInvites = invites
                .filter((invite) => {
                    if (invite.acceptedAt) return false;
                    if (!invite.expiresAt) return true;
                    return new Date(invite.expiresAt).getTime() > now;
                })
                .map(membershipFromInvite);
            return [...members, ...pendingInvites];
        } catch (error) {
            console.error('Error fetching team members:', error);
            return [];
        }
    },

    async inviteMember(email, name, role, categories = []) {
        try {
            const response = await authFetch('/api/admin/users/invite', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, name, role, categories }),
            });
            const payload = await response.json().catch(() => null);
            if (!response.ok) {
                throw new Error(payload?.message || payload?.error || `Invite failed (${response.status})`);
            }
            return payload;
        } catch (error) {
            console.error('Error inviting member:', error);
            throw error;
        }
    },

    async removeMember(membershipId, kind = 'profile') {
        try {
            const response = await authFetch('/api/admin/users/remove', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: membershipId, kind }),
            });
            const payload = await response.json().catch(() => null);
            if (!response.ok) {
                throw new Error(payload?.message || payload?.error || `Remove failed (${response.status})`);
            }
            return true;
        } catch (error) {
            console.error('Error removing member:', error);
            throw error;
        }
    },

    async updateMemberRole(profileId, role) {
        try {
            const response = await authFetch('/api/admin/users/role', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ profileId, role }),
            });
            const payload = await response.json().catch(() => null);
            if (!response.ok) {
                throw new Error(payload?.message || payload?.error || `Role update failed (${response.status})`);
            }
            return payload;
        } catch (error) {
            console.error('Error updating member role:', error);
            throw error;
        }
    },
};

export const adminService = {
    async getProfiles() {
        try {
            const profiles = await listAllDocuments(COLLECTIONS.PROFILES, [Query.orderAsc('name')]);
            return profiles.map(normalizeProfileDoc);
        } catch (error) {
            console.error('Error fetching profiles:', error);
            return [];
        }
    },

    async updateProfileStatus(id, status) {
        try {
            try {
                const response = await authFetch('/api/admin/users/status', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ profileId: id, status }),
                });
                if (response.ok) {
                    return await response.json();
                }
            } catch (error) {
                console.warn('Status API unavailable, updating profile directly:', error?.message || error);
            }
            return await databases.updateDocument(DB_ID, COLLECTIONS.PROFILES, id, { status });
        } catch (error) {
            console.error('Error updating profile status:', error);
            throw error;
        }
    },

    async getSettings() {
        try {
            return await databases.getDocument(DB_ID, COLLECTIONS.CONFIGS, SETTINGS_DOCUMENT_ID);
        } catch (error) {
            if (!isNotFound(error)) console.error('Error fetching config:', error);
            return {
                $id: SETTINGS_DOCUMENT_ID,
                site_name: 'Explainer',
                maintenance_mode: false,
                breaking_news_active: false,
                breaking_news_text: '',
            };
        }
    },

    async updateSettings(id, data) {
        try {
            const payload = {
                site_name: data.site_name ?? '',
                maintenance_mode: data.maintenance_mode === true,
                breaking_news_active: data.breaking_news_active === true,
                breaking_news_text: data.breaking_news_text ?? '',
            };
            const documentId = id || SETTINGS_DOCUMENT_ID;
            try {
                return await databases.updateDocument(DB_ID, COLLECTIONS.CONFIGS, documentId, payload);
            } catch (error) {
                if (!isNotFound(error)) throw error;
                return await databases.createDocument(
                    DB_ID,
                    COLLECTIONS.CONFIGS,
                    SETTINGS_DOCUMENT_ID,
                    payload,
                );
            }
        } catch (error) {
            console.error('Error updating config:', error);
            throw error;
        }
    },
};

export const logService = {
    async getSystemLogs() {
        try {
            const response = await account.listLogs();
            return response.logs || [];
        } catch (error) {
            console.error('Error fetching system logs:', error);
            return [];
        }
    },
};

export const newsletterService = {
    async getSubscribers(limit = 500) {
        try {
            const response = await databases.listDocuments(DB_ID, COLLECTIONS.SUBSCRIBERS, [
                Query.orderDesc('subscribedAt'),
                Query.limit(Math.min(limit, 100)),
            ]);
            return {
                documents: response.documents || [],
                total: Number(response.total ?? 0),
            };
        } catch (error) {
            console.error('Error fetching subscribers:', error);
            return { documents: [], total: 0 };
        }
    },

    async deleteSubscriber(id) {
        try {
            await databases.deleteDocument(DB_ID, COLLECTIONS.SUBSCRIBERS, id);
            return true;
        } catch (error) {
            console.error('Error deleting subscriber:', error);
            return false;
        }
    },

    async getSubscribersCount() {
        try {
            return await countDocuments(COLLECTIONS.SUBSCRIBERS);
        } catch (error) {
            console.error('Error fetching subscriber count:', error);
            return 0;
        }
    },

    async subscribe(email) {
        try {
            return await databases.createDocument(DB_ID, COLLECTIONS.SUBSCRIBERS, ID.unique(), {
                email: email.trim().toLowerCase(),
                status: 'active',
                subscribedAt: new Date().toISOString(),
            });
        } catch (error) {
            console.error('Newsletter subscription error:', error);
            throw error;
        }
    },
};

export { parseJSON, toJSONString };
