import {
    databases,
    storage,
    DB_ID,
    BUCKET_ID,
    COLLECTIONS,
    Query,
    ID,
    isNotFound,
    listAllDocuments,
    mediaUrl,
    fileViewUrl,
} from './appwrite';
import { normalizeMediaDoc } from './story-utils';

const USER_KEY = 'explainer_admin_user';

function currentUserId() {
    if (typeof window === 'undefined') return null;
    try {
        return JSON.parse(window.localStorage.getItem(USER_KEY) || '{}').id || null;
    } catch (error) {
        return null;
    }
}

export const mediaService = {
    async uploadMedia(file, metadata = {}) {
        const uploaded = await storage.createFile(BUCKET_ID, ID.unique(), file);
        const url = fileViewUrl(uploaded.$id);
        const record = await databases.createDocument(DB_ID, COLLECTIONS.MEDIA, ID.unique(), {
            fileId: uploaded.$id,
            filename: metadata.filename || file.name || 'upload',
            originalName: file.name || metadata.filename || 'upload',
            mimeType: file.type || metadata.mimeType || 'application/octet-stream',
            size: file.size || 0,
            url,
            tags: JSON.stringify(metadata.tags || []),
            usage: JSON.stringify(metadata.usage || []),
            caption: metadata.caption || '',
            altText: metadata.altText || '',
            uploadedBy: currentUserId() || '',
            uploadedAt: new Date().toISOString(),
        });
        return {
            url: mediaUrl(url),
            fileId: uploaded.$id,
            record: normalizeMediaDoc(record),
        };
    },

    async getMediaLibrary(options = {}) {
        try {
            const documents = await listAllDocuments(COLLECTIONS.MEDIA, [Query.orderDesc('uploadedAt')]);
            let items = documents.map(normalizeMediaDoc);

            if (options.tag) {
                items = items.filter((item) => (item.tags || []).includes(options.tag));
            }
            if (options.type) {
                const type = String(options.type).toLowerCase();
                items = items.filter((item) => String(item.mimeType || '').toLowerCase().includes(type));
            }
            if (options.search) {
                const needle = String(options.search).toLowerCase();
                items = items.filter(
                    (item) =>
                        String(item.filename || '').toLowerCase().includes(needle) ||
                        String(item.originalName || '').toLowerCase().includes(needle) ||
                        String(item.caption || '').toLowerCase().includes(needle),
                );
            }

            const limit = options.limit || 100;
            return items.slice(0, limit).map((item) => ({ ...item, url: mediaUrl(item.url) }));
        } catch (error) {
            console.error('Error fetching media library:', error);
            return [];
        }
    },

    async getMediaById(id) {
        try {
            const item = normalizeMediaDoc(await databases.getDocument(DB_ID, COLLECTIONS.MEDIA, id));
            return { ...item, url: mediaUrl(item.url) };
        } catch (error) {
            if (!isNotFound(error)) console.error('Error fetching media:', error);
            return null;
        }
    },

    async updateMediaMetadata(id, metadata) {
        const payload = {};
        if (metadata.tags !== undefined) payload.tags = JSON.stringify(metadata.tags || []);
        if (metadata.usage !== undefined) payload.usage = JSON.stringify(metadata.usage || []);
        if (metadata.caption !== undefined) payload.caption = metadata.caption ?? '';
        if (metadata.altText !== undefined) payload.altText = metadata.altText ?? '';

        const updated = normalizeMediaDoc(
            await databases.updateDocument(DB_ID, COLLECTIONS.MEDIA, id, payload),
        );
        return { ...updated, url: mediaUrl(updated.url) };
    },

    async deleteMedia(id, fileId) {
        try {
            if (fileId) {
                try {
                    await storage.deleteFile(BUCKET_ID, fileId);
                } catch (error) {
                    if (!isNotFound(error)) console.warn('Storage delete failed:', error?.message || error);
                }
            }
            await databases.deleteDocument(DB_ID, COLLECTIONS.MEDIA, id);
            return true;
        } catch (error) {
            console.error('Error deleting media:', error);
            return false;
        }
    },

    async addTag(mediaId, tag) {
        try {
            const media = await this.getMediaById(mediaId);
            const tags = media.tags || [];
            if (!tags.includes(tag)) {
                tags.push(tag);
                await this.updateMediaMetadata(mediaId, { tags });
            }
            return tags;
        } catch (error) {
            console.error('Error adding tag:', error);
            throw error;
        }
    },

    async removeTag(mediaId, tag) {
        try {
            const media = await this.getMediaById(mediaId);
            const tags = (media.tags || []).filter((item) => item !== tag);
            await this.updateMediaMetadata(mediaId, { tags });
            return tags;
        } catch (error) {
            console.error('Error removing tag:', error);
            throw error;
        }
    },

    async getPopularTags() {
        try {
            const documents = await listAllDocuments(COLLECTIONS.MEDIA);
            const counts = new Map();
            for (const doc of documents) {
                const item = normalizeMediaDoc(doc);
                for (const tag of item.tags || []) {
                    counts.set(tag, (counts.get(tag) || 0) + 1);
                }
            }
            return Array.from(counts.entries())
                .map(([tag, count]) => ({ tag, count }))
                .sort((a, b) => b.count - a.count);
        } catch (error) {
            console.error('Error fetching popular tags:', error);
            return [];
        }
    },

    async trackUsage(mediaId, storyId) {
        try {
            const media = await this.getMediaById(mediaId);
            if (!media) return;
            const usage = media.usage || [];
            if (usage.includes(storyId)) return;
            await this.updateMediaMetadata(mediaId, { usage: [...usage, storyId] });
        } catch (error) {
            console.error('Error tracking media usage:', error);
        }
    },
};

export function useImageOptimizer() {
    const optimizeImage = async (file, options = {}) => {
        const {
            maxWidth = 1920,
            maxHeight = 1080,
            quality = 0.85,
            format = 'webp',
        } = options;

        return new Promise((resolve, reject) => {
            const img = new Image();
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');

            img.onload = () => {
                let { width, height } = img;

                if (width > maxWidth) {
                    height = (height * maxWidth) / width;
                    width = maxWidth;
                }
                if (height > maxHeight) {
                    width = (width * maxHeight) / height;
                    height = maxHeight;
                }

                canvas.width = width;
                canvas.height = height;
                ctx.drawImage(img, 0, 0, width, height);

                const mimeType = format === 'webp' ? 'image/webp' :
                    format === 'jpeg' ? 'image/jpeg' :
                        'image/png';

                canvas.toBlob(
                    (blob) => {
                        const optimizedFile = new File([blob], file.name.replace(/\.[^/.]+$/, `.${format}`), {
                            type: mimeType,
                        });
                        resolve({
                            file: optimizedFile,
                            originalSize: file.size,
                            optimizedSize: optimizedFile.size,
                            dimensions: { width, height },
                        });
                    },
                    mimeType,
                    quality,
                );
            };

            img.onerror = reject;
            img.src = URL.createObjectURL(file);
        });
    };

    const generateThumbnail = async (file, size = 200) => {
        return optimizeImage(file, {
            maxWidth: size,
            maxHeight: size,
            quality: 0.75,
            format: 'webp',
        });
    };

    const generateResponsiveSet = async (file) => {
        const sizes = [
            { name: 'thumbnail', width: 200 },
            { name: 'small', width: 400 },
            { name: 'medium', width: 800 },
            { name: 'large', width: 1200 },
            { name: 'xlarge', width: 1920 },
        ];

        const results = {};
        for (const size of sizes) {
            results[size.name] = await optimizeImage(file, {
                maxWidth: size.width,
                quality: 0.85,
                format: 'webp',
            });
        }
        return results;
    };

    return { optimizeImage, generateThumbnail, generateResponsiveSet };
}
