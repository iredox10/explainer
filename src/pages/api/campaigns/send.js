import {
    serverDatabases,
    isAppwriteConfigured,
    DB_ID,
    COLLECTIONS,
    Query,
} from '../../../lib/server-appwrite.js';
import { requireEditor, sendEmail, json } from '../../../lib/server-api.js';
import { listAllDocuments } from '../../../lib/server-appwrite.js';

export const prerender = false;

export const POST = async ({ request }) => {
    if (!isAppwriteConfigured) {
        return json({ message: 'Campaign service is not configured.' }, 503);
    }

    try {
        await requireEditor(request, ['editor', 'superadmin']);
    } catch (error) {
        return json({ message: error.status === 403 ? 'Forbidden' : 'Unauthorized' }, error.status || 401);
    }

    let body;
    try {
        body = await request.json();
    } catch (error) {
        return json({ message: 'Invalid JSON body.' }, 400);
    }

    const campaignId = typeof body?.campaignId === 'string' ? body.campaignId : '';
    const subscriberIds = Array.isArray(body?.subscriberIds) ? body.subscriberIds : [];
    if (!campaignId) return json({ message: 'campaignId is required.' }, 400);

    try {
        const campaign = await serverDatabases.getDocument(DB_ID, COLLECTIONS.CAMPAIGNS, campaignId);
        const allSubscribers = await listAllDocuments(serverDatabases, COLLECTIONS.SUBSCRIBERS);
        const recipients = subscriberIds.length
            ? allSubscribers.filter((subscriber) => subscriberIds.includes(subscriber.$id))
            : allSubscribers.filter((subscriber) => subscriber.status === 'active');

        let sent = 0;
        let failed = 0;

        for (let index = 0; index < recipients.length; index += 10) {
            const batch = recipients.slice(index, index + 10);
            const results = await Promise.all(
                batch.map((recipient) =>
                    sendEmail({
                        to: recipient.email,
                        subject: campaign.subject,
                        html: campaign.html || campaign.text || '',
                        text: campaign.text || undefined,
                    }),
                ),
            );
            for (const result of results) {
                if (result.success) sent += 1;
                else failed += 1;
            }
        }

        const updated = await serverDatabases.updateDocument(DB_ID, COLLECTIONS.CAMPAIGNS, campaignId, {
            status: 'sent',
            sentCount: sent,
            failedCount: failed,
            totalRecipients: recipients.length,
            sentAt: new Date().toISOString(),
        });

        return json({ success: true, campaign: updated });
    } catch (error) {
        console.error('[CAMPAIGNS] Send failed:', error?.message || error);
        return json({ message: error?.message || 'Failed to send campaign.' }, 500);
    }
};
