import {
    databases,
    DB_ID,
    COLLECTIONS,
    Query,
    ID,
    listAllDocuments,
} from './appwrite';

async function fetchEvents(params = {}) {
    const queries = [];
    if (params.storyId) queries.push(Query.equal('storyId', params.storyId));
    queries.push(Query.orderDesc('timestamp'));

    let documents = await listAllDocuments(COLLECTIONS.ANALYTICS, queries);

    if (params.days) {
        const cutoff = Date.now() - Number(params.days) * 24 * 60 * 60 * 1000;
        documents = documents.filter((doc) => {
            const stamp = doc.timestamp || doc.$createdAt;
            if (!stamp) return true;
            return new Date(stamp).getTime() >= cutoff;
        });
    }

    const limit = Number(params.limit || 5000);
    return documents.slice(0, limit);
}

export const analyticsService = {
    async trackPageview(data) {
        try {
            const now = new Date();
            const payload = {
                storyId: data.storyId || '',
                visitorId: data.visitorId || 'anonymous',
                path: data.path || '/',
                referrer: data.referrer || 'direct',
                device: data.device || 'desktop',
                userAgent: data.userAgent || '',
                eventDate: data.date || now.toISOString().split('T')[0],
                timestamp: data.timestamp || now.toISOString(),
            };
            if (data.timeOnPage !== undefined && data.timeOnPage !== null) {
                payload.timeOnPage = Math.trunc(Number(data.timeOnPage)) || 0;
            }
            return await databases.createDocument(DB_ID, COLLECTIONS.ANALYTICS, ID.unique(), payload);
        } catch (error) {
            console.error('Error tracking pageview:', error);
            return null;
        }
    },

    async trackScrollDepth(storyId, data) {
        try {
            return await databases.createDocument(DB_ID, COLLECTIONS.SCROLL_DEPTH, ID.unique(), {
                storyId,
                visitorId: data.visitorId || 'anonymous',
                maxDepth: Math.trunc(Number(data.maxDepth)) || 0,
                currentStep: Math.trunc(Number(data.currentStep)) || 0,
                totalSteps: Math.trunc(Number(data.totalSteps)) || 0,
                viewport: data.viewport || '',
                timestamp: data.timestamp || new Date().toISOString(),
            });
        } catch (error) {
            console.error('Error tracking scroll depth:', error);
            return null;
        }
    },

    async getStoryAnalytics(storyId, days = 30) {
        try {
            const documents = await fetchEvents({ storyId, days, limit: 5000 });
            return this.aggregateAnalytics(documents);
        } catch (error) {
            console.error('Error fetching story analytics:', error);
            return this.getEmptyAnalytics();
        }
    },

    async getDashboardStats(days = 7) {
        try {
            const documents = await fetchEvents({ days, limit: 10000 });
            return this.aggregateDashboardStats(documents);
        } catch (error) {
            console.error('Error fetching dashboard stats:', error);
            return this.getEmptyDashboardStats();
        }
    },

    async getTopStories(limit = 10, days = 7) {
        try {
            const documents = await fetchEvents({ days, limit: 10000 });

            const storyViews = {};
            documents.forEach((doc) => {
                if (doc.storyId) {
                    storyViews[doc.storyId] = (storyViews[doc.storyId] || 0) + 1;
                }
            });

            return Object.entries(storyViews)
                .sort((a, b) => b[1] - a[1])
                .slice(0, limit)
                .map(([storyId, views]) => ({ storyId, views }));
        } catch (error) {
            console.error('Error fetching top stories:', error);
            return [];
        }
    },

    async getTrafficByDay(days = 30) {
        try {
            const documents = await fetchEvents({ days, limit: 10000 });

            const byDay = {};
            documents.forEach((doc) => {
                const stamp = doc.timestamp || doc.$createdAt || '';
                const day = doc.eventDate || doc.date || String(stamp).split('T')[0];
                if (!day) return;
                byDay[day] = (byDay[day] || 0) + 1;
            });

            return Object.entries(byDay)
                .map(([date, views]) => ({ date, views }))
                .sort((a, b) => a.date.localeCompare(b.date));
        } catch (error) {
            console.error('Error fetching traffic by day:', error);
            return [];
        }
    },

    async getReferralSources(days = 30) {
        try {
            const documents = await fetchEvents({ days, limit: 10000 });

            const sources = {};
            documents.forEach((doc) => {
                const source = this.parseReferrer(doc.referrer);
                sources[source] = (sources[source] || 0) + 1;
            });

            return Object.entries(sources)
                .map(([source, count]) => ({ source, count }))
                .sort((a, b) => b.count - a.count);
        } catch (error) {
            console.error('Error fetching referral sources:', error);
            return [];
        }
    },

    async getScrollDepthStats(storyId) {
        try {
            const documents = await listAllDocuments(COLLECTIONS.SCROLL_DEPTH, [
                Query.equal('storyId', storyId),
                Query.orderDesc('timestamp'),
            ]);
            return this.aggregateScrollDepth(documents.slice(0, 1000));
        } catch (error) {
            console.error('Error fetching scroll depth stats:', error);
            return null;
        }
    },

    aggregateAnalytics(documents) {
        const totalViews = documents.length;
        const uniqueVisitors = new Set(documents.map((d) => d.visitorId)).size;
        const avgTimeOnPage = this.calculateAvgTime(documents);
        const byReferrer = this.groupBy(documents, 'referrer');
        const byDevice = this.groupBy(documents, 'device');

        return {
            totalViews,
            uniqueVisitors,
            avgTimeOnPage,
            byReferrer,
            byDevice,
            documents,
        };
    },

    aggregateDashboardStats(documents) {
        const totalPageviews = documents.length;
        const uniqueVisitors = new Set(documents.map((d) => d.visitorId)).size;
        const byStory = this.groupBy(documents, 'storyId');
        const byReferrer = this.groupBy(documents, 'referrer');
        const byPath = this.groupBy(documents, 'path');

        return {
            totalPageviews,
            uniqueVisitors,
            storiesViewed: Object.keys(byStory).length,
            topReferrers: Object.entries(byReferrer)
                .sort((a, b) => b[1].length - a[1].length)
                .slice(0, 5)
                .map(([source, docs]) => ({ source, count: docs.length })),
            topPages: Object.entries(byPath)
                .sort((a, b) => b[1].length - a[1].length)
                .slice(0, 10)
                .map(([path, docs]) => ({ path, views: docs.length })),
        };
    },

    aggregateScrollDepth(documents) {
        if (documents.length === 0) return null;

        const depthBuckets = {
            '0-25': 0,
            '25-50': 0,
            '50-75': 0,
            '75-100': 0,
        };

        let totalDepth = 0;
        documents.forEach((doc) => {
            const depth = doc.maxDepth || 0;
            totalDepth += depth;

            if (depth < 25) depthBuckets['0-25']++;
            else if (depth < 50) depthBuckets['25-50']++;
            else if (depth < 75) depthBuckets['50-75']++;
            else depthBuckets['75-100']++;
        });

        return {
            avgDepth: Math.round(totalDepth / documents.length),
            depthBuckets,
            totalReaders: documents.length,
            completions: depthBuckets['75-100'],
        };
    },

    groupBy(arr, key) {
        return arr.reduce((acc, item) => {
            const value = item[key] || 'unknown';
            if (!acc[value]) acc[value] = [];
            acc[value].push(item);
            return acc;
        }, {});
    },

    calculateAvgTime(documents) {
        const times = documents.filter((d) => d.timeOnPage).map((d) => d.timeOnPage);
        if (times.length === 0) return 0;
        return Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    },

    parseReferrer(referrer) {
        if (!referrer || referrer === 'direct') return 'Direct';
        try {
            const url = new URL(referrer);
            const hostname = url.hostname.replace('www.', '');

            if (hostname.includes('google')) return 'Google';
            if (hostname.includes('twitter') || hostname.includes('t.co') || hostname.includes('x.com')) return 'Twitter/X';
            if (hostname.includes('facebook') || hostname.includes('fb.com')) return 'Facebook';
            if (hostname.includes('linkedin')) return 'LinkedIn';
            if (hostname.includes('reddit')) return 'Reddit';
            return hostname;
        } catch (error) {
            return 'Other';
        }
    },

    getEmptyAnalytics() {
        return {
            totalViews: 0,
            uniqueVisitors: 0,
            avgTimeOnPage: 0,
            byReferrer: {},
            byDevice: {},
            documents: [],
        };
    },

    getEmptyDashboardStats() {
        return {
            totalPageviews: 0,
            uniqueVisitors: 0,
            storiesViewed: 0,
            topReferrers: [],
            topPages: [],
        };
    },
};

export function useAnalytics() {
    const trackPageview = async (data) => {
        const visitorId = localStorage.getItem('explainer_visitor_id') ||
            'v_' + Math.random().toString(36).substr(2, 9);
        localStorage.setItem('explainer_visitor_id', visitorId);

        return analyticsService.trackPageview({
            ...data,
            visitorId,
            referrer: document.referrer || 'direct',
            device: getDeviceType(),
            path: window.location.pathname,
            userAgent: navigator.userAgent,
        });
    };

    const trackScrollDepth = async (storyId, maxDepth) => {
        const visitorId = localStorage.getItem('explainer_visitor_id');
        return analyticsService.trackScrollDepth(storyId, {
            visitorId,
            maxDepth,
            viewport: `${window.innerWidth}x${window.innerHeight}`,
        });
    };

    return { trackPageview, trackScrollDepth };
}

function getDeviceType() {
    const ua = navigator.userAgent;
    if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
        return 'tablet';
    }
    if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(ua)) {
        return 'mobile';
    }
    return 'desktop';
}
