import { Client, TablesDB, Storage, Teams, Users, Query, ID, Permission, Role } from 'node-appwrite';
import dotenv from 'dotenv';

dotenv.config();

const ENDPOINT = process.env.APPWRITE_ENDPOINT || process.env.PUBLIC_APPWRITE_ENDPOINT;
const PROJECT_ID = process.env.APPWRITE_PROJECT_ID || process.env.PUBLIC_APPWRITE_PROJECT_ID;
const API_KEY = process.env.APPWRITE_API_KEY;

if (!ENDPOINT || !PROJECT_ID || !API_KEY) {
    console.error('Missing Appwrite configuration. Set APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and APPWRITE_API_KEY in .env.');
    process.exit(1);
}

const DB_ID = process.env.APPWRITE_DATABASE_ID || process.env.PUBLIC_APPWRITE_DATABASE_ID || 'vox_cms';
const BUCKET_ID = process.env.APPWRITE_BUCKET_ID || process.env.PUBLIC_APPWRITE_BUCKET_ID || 'media';
const TEAM_ID = process.env.APPWRITE_TEAM_ID || process.env.PUBLIC_APPWRITE_TEAM_ID || 'editors';

const client = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(API_KEY);
const tablesDB = new TablesDB(client);
const storage = new Storage(client);
const teams = new Teams(client);
const users = new Users(client);

const teamPermission = Role.team(TEAM_ID);

const publicRead = [
    Permission.read(Role.any()),
    Permission.create(teamPermission),
    Permission.update(teamPermission),
    Permission.delete(teamPermission),
];

const teamOnly = [
    Permission.read(teamPermission),
    Permission.create(teamPermission),
    Permission.update(teamPermission),
    Permission.delete(teamPermission),
];

const publicCreate = [
    Permission.read(Role.any()),
    Permission.create(Role.any()),
    Permission.update(teamPermission),
    Permission.delete(teamPermission),
];

const publicCreateTeamRead = [
    Permission.read(teamPermission),
    Permission.create(Role.any()),
    Permission.update(teamPermission),
    Permission.delete(teamPermission),
];

const collections = [
    {
        id: 'stories',
        name: 'Stories',
        permissions: publicRead,
        attributes: [
            { key: 'headline', type: 'varchar', size: 500, required: true },
            { key: 'subhead', type: 'text' },
            { key: 'category', type: 'varchar', size: 200 },
            { key: 'author', type: 'varchar', size: 200 },
            { key: 'author_id', type: 'varchar', size: 64 },
            { key: 'editor_id', type: 'varchar', size: 64 },
            { key: 'role', type: 'varchar', size: 200 },
            { key: 'status', type: 'varchar', size: 40, default: 'Draft' },
            { key: 'workflow_status', type: 'varchar', size: 40, default: 'draft' },
            { key: 'layout', type: 'varchar', size: 40, default: 'standard' },
            { key: 'slug', type: 'varchar', size: 300, required: true },
            { key: 'heroImage', type: 'text' },
            { key: 'videoUrl', type: 'text' },
            { key: 'leftVideoUrl', type: 'text' },
            { key: 'rightVideoUrl', type: 'text' },
            { key: 'ambientAudioUrl', type: 'text' },
            { key: 'content', type: 'mediumtext' },
            { key: 'scrollySections', type: 'mediumtext' },
            { key: 'date', type: 'varchar', size: 64 },
            { key: 'readTime', type: 'varchar', size: 64 },
            { key: 'seriesSlug', type: 'varchar', size: 200 },
            { key: 'seriesPart', type: 'integer' },
            { key: 'isFeatured', type: 'boolean', default: false },
            { key: 'locked_by', type: 'varchar', size: 64 },
            { key: 'locked_at', type: 'datetime' },
            { key: 'version_log', type: 'mediumtext' },
            { key: 'tags', type: 'text' },
            { key: 'sources', type: 'mediumtext' },
            { key: 'footnotes', type: 'mediumtext' },
            { key: 'related', type: 'mediumtext' },
            { key: 'seo', type: 'mediumtext' },
            { key: 'revisionSnapshots', type: 'mediumtext' },
            { key: 'publishedAt', type: 'datetime' },
            { key: 'scheduledAt', type: 'datetime' },
        ],
        indexes: [
            { key: 'slug_unique', type: 'unique', attributes: ['slug'] },
            { key: 'status_idx', type: 'key', attributes: ['status'] },
            { key: 'workflow_status_idx', type: 'key', attributes: ['workflow_status'] },
            { key: 'published_at_idx', type: 'key', attributes: ['publishedAt'] },
            { key: 'category_idx', type: 'key', attributes: ['category'] },
            { key: 'series_idx', type: 'key', attributes: ['seriesSlug'] },
            { key: 'headline_search', type: 'fulltext', attributes: ['headline'] },
            { key: 'subhead_search', type: 'fulltext', attributes: ['subhead'] },
        ],
    },
    {
        id: 'categories',
        name: 'Categories',
        permissions: publicRead,
        attributes: [
            { key: 'name', type: 'varchar', size: 200, required: true },
            { key: 'slug', type: 'varchar', size: 200, required: true },
            { key: 'description', type: 'varchar', size: 500 },
            { key: 'color', type: 'varchar', size: 20, default: '#000000' },
        ],
        indexes: [
            { key: 'slug_unique', type: 'unique', attributes: ['slug'] },
            { key: 'name_idx', type: 'key', attributes: ['name'] },
        ],
    },
    {
        id: 'authors',
        name: 'Authors',
        permissions: publicRead,
        attributes: [
            { key: 'name', type: 'varchar', size: 200, required: true },
            { key: 'role', type: 'varchar', size: 200 },
            { key: 'email', type: 'varchar', size: 320 },
            { key: 'bio', type: 'text' },
            { key: 'slug', type: 'varchar', size: 200, required: true },
            { key: 'imageUrl', type: 'text' },
        ],
        indexes: [
            { key: 'slug_unique', type: 'unique', attributes: ['slug'] },
            { key: 'email_idx', type: 'key', attributes: ['email'] },
        ],
    },
    {
        id: 'profiles',
        name: 'Profiles',
        permissions: teamOnly,
        attributes: [
            { key: 'userId', type: 'varchar', size: 64, required: true },
            { key: 'email', type: 'varchar', size: 320, required: true },
            { key: 'name', type: 'varchar', size: 200, required: true },
            { key: 'role', type: 'varchar', size: 40, default: 'staff_writer' },
            { key: 'status', type: 'varchar', size: 20, default: 'active' },
            { key: 'categories', type: 'text' },
        ],
        indexes: [
            { key: 'userId_unique', type: 'unique', attributes: ['userId'] },
            { key: 'email_idx', type: 'key', attributes: ['email'] },
        ],
    },
    {
        id: 'invites',
        name: 'Invites',
        permissions: teamOnly,
        attributes: [
            { key: 'email', type: 'varchar', size: 320, required: true },
            { key: 'name', type: 'varchar', size: 200, required: true },
            { key: 'role', type: 'varchar', size: 40, default: 'staff_writer' },
            { key: 'categories', type: 'text' },
            { key: 'tokenHash', type: 'varchar', size: 128, required: true },
            { key: 'invitedBy', type: 'varchar', size: 64 },
            { key: 'expiresAt', type: 'datetime' },
            { key: 'acceptedAt', type: 'datetime' },
        ],
        indexes: [
            { key: 'tokenHash_unique', type: 'unique', attributes: ['tokenHash'] },
            { key: 'email_idx', type: 'key', attributes: ['email'] },
        ],
    },
    {
        id: 'configs',
        name: 'Site Configuration',
        permissions: [
            Permission.read(Role.any()),
            Permission.create(teamPermission),
            Permission.update(teamPermission),
            Permission.delete(teamPermission),
        ],
        attributes: [
            { key: 'site_name', type: 'varchar', size: 200, default: 'Explainer' },
            { key: 'maintenance_mode', type: 'boolean', default: false },
            { key: 'breaking_news_active', type: 'boolean', default: false },
            { key: 'breaking_news_text', type: 'varchar', size: 1000 },
        ],
        indexes: [],
    },
    {
        id: 'media',
        name: 'Media Library',
        permissions: publicRead,
        attributes: [
            { key: 'fileId', type: 'varchar', size: 128, required: true },
            { key: 'filename', type: 'varchar', size: 500 },
            { key: 'originalName', type: 'varchar', size: 500 },
            { key: 'mimeType', type: 'varchar', size: 200 },
            { key: 'size', type: 'integer' },
            { key: 'url', type: 'text', required: true },
            { key: 'tags', type: 'text' },
            { key: 'usage', type: 'text' },
            { key: 'caption', type: 'text' },
            { key: 'altText', type: 'text' },
            { key: 'width', type: 'integer' },
            { key: 'height', type: 'integer' },
            { key: 'uploadedBy', type: 'varchar', size: 64 },
            { key: 'uploadedAt', type: 'datetime' },
        ],
        indexes: [
            { key: 'fileId_idx', type: 'key', attributes: ['fileId'] },
            { key: 'mimeType_idx', type: 'key', attributes: ['mimeType'] },
            { key: 'uploadedAt_idx', type: 'key', attributes: ['uploadedAt'] },
        ],
    },
    {
        id: 'subscribers',
        name: 'Newsletter Subscribers',
        permissions: publicCreate,
        attributes: [
            { key: 'email', type: 'varchar', size: 320, required: true },
            { key: 'status', type: 'varchar', size: 20, default: 'active' },
            { key: 'subscribedAt', type: 'datetime' },
        ],
        indexes: [
            { key: 'email_unique', type: 'unique', attributes: ['email'] },
            { key: 'status_idx', type: 'key', attributes: ['status'] },
        ],
    },
    {
        id: 'campaigns',
        name: 'Email Campaigns',
        permissions: teamOnly,
        attributes: [
            { key: 'subject', type: 'varchar', size: 600, required: true },
            { key: 'html', type: 'mediumtext' },
            { key: 'text', type: 'mediumtext' },
            { key: 'status', type: 'varchar', size: 40, default: 'draft' },
            { key: 'totalRecipients', type: 'integer', default: 0 },
            { key: 'sentCount', type: 'integer', default: 0 },
            { key: 'failedCount', type: 'integer', default: 0 },
            { key: 'openCount', type: 'integer', default: 0 },
            { key: 'clickCount', type: 'integer', default: 0 },
            { key: 'sentAt', type: 'datetime' },
        ],
        indexes: [
            { key: 'sentAt_idx', type: 'key', attributes: ['sentAt'] },
            { key: 'status_idx', type: 'key', attributes: ['status'] },
        ],
    },
    {
        id: 'analytics',
        name: 'Analytics Events',
        permissions: publicCreateTeamRead,
        attributes: [
            { key: 'storyId', type: 'varchar', size: 128 },
            { key: 'visitorId', type: 'varchar', size: 128, required: true },
            { key: 'path', type: 'varchar', size: 1000, required: true },
            { key: 'referrer', type: 'varchar', size: 1000 },
            { key: 'device', type: 'varchar', size: 40 },
            { key: 'userAgent', type: 'varchar', size: 1000 },
            { key: 'timeOnPage', type: 'integer' },
            { key: 'eventDate', type: 'varchar', size: 20, required: true },
            { key: 'timestamp', type: 'datetime' },
        ],
        indexes: [
            { key: 'storyId_idx', type: 'key', attributes: ['storyId'] },
            { key: 'visitorId_idx', type: 'key', attributes: ['visitorId'] },
            { key: 'eventDate_idx', type: 'key', attributes: ['eventDate'] },
            { key: 'timestamp_idx', type: 'key', attributes: ['timestamp'] },
        ],
    },
    {
        id: 'scroll_depth',
        name: 'Scroll Depth',
        permissions: publicCreateTeamRead,
        attributes: [
            { key: 'storyId', type: 'varchar', size: 128, required: true },
            { key: 'visitorId', type: 'varchar', size: 128 },
            { key: 'maxDepth', type: 'integer' },
            { key: 'currentStep', type: 'integer' },
            { key: 'totalSteps', type: 'integer' },
            { key: 'viewport', type: 'varchar', size: 64 },
            { key: 'timestamp', type: 'datetime' },
        ],
        indexes: [
            { key: 'storyId_idx', type: 'key', attributes: ['storyId'] },
            { key: 'timestamp_idx', type: 'key', attributes: ['timestamp'] },
        ],
    },
    {
        id: 'comments',
        name: 'Editorial Comments',
        permissions: teamOnly,
        attributes: [
            { key: 'storyId', type: 'varchar', size: 128, required: true },
            { key: 'blockId', type: 'varchar', size: 128, required: true },
            { key: 'content', type: 'text', required: true },
            { key: 'authorId', type: 'varchar', size: 64 },
            { key: 'authorName', type: 'varchar', size: 200 },
            { key: 'authorEmail', type: 'varchar', size: 320 },
            { key: 'resolved', type: 'boolean', default: false },
            { key: 'resolvedAt', type: 'datetime' },
            { key: 'resolvedById', type: 'varchar', size: 64 },
            { key: 'resolvedByName', type: 'varchar', size: 200 },
            { key: 'replies', type: 'mediumtext' },
            { key: 'createdAt', type: 'datetime' },
        ],
        indexes: [
            { key: 'storyId_idx', type: 'key', attributes: ['storyId'] },
            { key: 'blockId_idx', type: 'key', attributes: ['blockId'] },
            { key: 'resolved_idx', type: 'key', attributes: ['resolved'] },
        ],
    },
    {
        id: 'activity_log',
        name: 'Activity Log',
        permissions: teamOnly,
        attributes: [
            { key: 'type', type: 'varchar', size: 100, required: true },
            { key: 'storyId', type: 'varchar', size: 128 },
            { key: 'userId', type: 'varchar', size: 64 },
            { key: 'userName', type: 'varchar', size: 200 },
            { key: 'details', type: 'mediumtext' },
            { key: 'timestamp', type: 'datetime' },
        ],
        indexes: [
            { key: 'type_idx', type: 'key', attributes: ['type'] },
            { key: 'storyId_idx', type: 'key', attributes: ['storyId'] },
            { key: 'userId_idx', type: 'key', attributes: ['userId'] },
            { key: 'timestamp_idx', type: 'key', attributes: ['timestamp'] },
        ],
    },
    {
        id: 'notifications',
        name: 'Notifications',
        permissions: teamOnly,
        attributes: [
            { key: 'userId', type: 'varchar', size: 64, required: true },
            { key: 'type', type: 'varchar', size: 100, required: true },
            { key: 'title', type: 'varchar', size: 255, required: true },
            { key: 'message', type: 'varchar', size: 1000 },
            { key: 'link', type: 'varchar', size: 500 },
            { key: 'read', type: 'boolean', default: false },
            { key: 'readAt', type: 'datetime' },
            { key: 'createdAt', type: 'datetime' },
        ],
        indexes: [
            { key: 'userId_idx', type: 'key', attributes: ['userId'] },
            { key: 'read_idx', type: 'key', attributes: ['read'] },
        ],
    },
    {
        id: 'assignments',
        name: 'Assignments',
        permissions: teamOnly,
        attributes: [
            { key: 'storyId', type: 'varchar', size: 128, required: true },
            { key: 'storyTitle', type: 'varchar', size: 500 },
            { key: 'assignedToId', type: 'varchar', size: 64, required: true },
            { key: 'assignedToName', type: 'varchar', size: 200 },
            { key: 'assignedById', type: 'varchar', size: 64 },
            { key: 'assignedByName', type: 'varchar', size: 200 },
            { key: 'deadline', type: 'datetime' },
            { key: 'status', type: 'varchar', size: 40, default: 'assigned' },
            { key: 'notes', type: 'text' },
            { key: 'createdAt', type: 'datetime' },
            { key: 'completedAt', type: 'datetime' },
        ],
        indexes: [
            { key: 'storyId_idx', type: 'key', attributes: ['storyId'] },
            { key: 'assignedToId_idx', type: 'key', attributes: ['assignedToId'] },
            { key: 'status_idx', type: 'key', attributes: ['status'] },
            { key: 'deadline_idx', type: 'key', attributes: ['deadline'] },
        ],
    },
];

function isConflict(error) {
    return error?.code === 409;
}

async function ensureDatabase() {
    try {
        await tablesDB.create({ databaseId: DB_ID, name: 'Explainer CMS' });
        console.log(`Created database ${DB_ID}`);
    } catch (error) {
        if (!isConflict(error)) throw error;
        console.log(`Database ${DB_ID} already exists`);
    }
}

async function ensureBucket() {
    try {
        await storage.createBucket({
            bucketId: BUCKET_ID,
            name: 'Media',
            permissions: [
                Permission.read(Role.any()),
                Permission.create(teamPermission),
                Permission.update(teamPermission),
                Permission.delete(teamPermission),
            ],
            fileSecurity: false,
            enabled: true,
            maximumFileSize: 50 * 1024 * 1024,
            allowedFileExtensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif', 'mp4', 'webm', 'mov', 'mp3', 'wav', 'pdf'],
            compression: 'none',
            encryption: true,
            antivirus: true,
            transformations: true,
        });
        console.log(`Created bucket ${BUCKET_ID}`);
    } catch (error) {
        if (!isConflict(error)) throw error;
        console.log(`Bucket ${BUCKET_ID} already exists`);
    }
}

async function ensureTeam() {
    try {
        await teams.create({ teamId: TEAM_ID, name: 'Editors' });
        console.log(`Created team ${TEAM_ID}`);
    } catch (error) {
        if (!isConflict(error)) throw error;
        console.log(`Team ${TEAM_ID} already exists`);
    }
}

async function ensureTable(table) {
    const params = {
        databaseId: DB_ID,
        tableId: table.id,
        name: table.name,
        permissions: table.permissions,
        rowSecurity: false,
        enabled: true,
    };
    try {
        await tablesDB.createTable(params);
        console.log(`Created table ${table.id}`);
    } catch (error) {
        if (!isConflict(error)) throw error;
        await tablesDB.updateTable(params);
        console.log(`Table ${table.id} already exists (permissions refreshed)`);
    }
}

async function createColumnRequest(tableId, columnType, body) {
    const url = `${ENDPOINT}/tablesdb/${DB_ID}/tables/${tableId}/columns/${columnType}`;
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'X-Appwrite-Project': PROJECT_ID,
            'X-Appwrite-Key': API_KEY,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
    });
    if (response.ok) return;
    let detail = {};
    try {
        detail = await response.json();
    } catch {
        // ignore non-JSON error bodies
    }
    if (response.status === 409 || /already exists/i.test(detail.message || '')) return;
    const error = new Error(detail.message || `Failed to create ${columnType} column ${body.key}`);
    error.code = response.status;
    error.type = detail.type;
    throw error;
}

async function ensureColumn(tableId, column) {
    try {
        const required = Boolean(column.required);
        if (column.type === 'varchar') {
            const body = { key: column.key, size: column.size || 255, required };
            if (column.default !== undefined) body.default = column.default;
            await createColumnRequest(tableId, 'varchar', body);
        } else if (column.type === 'text' || column.type === 'mediumtext') {
            const body = { key: column.key, required };
            if (column.default !== undefined) body.default = column.default;
            await createColumnRequest(tableId, column.type, body);
        } else {
            const params = {
                databaseId: DB_ID,
                tableId,
                key: column.key,
                required,
            };
            if (column.type === 'integer') {
                if (column.default !== undefined) params.xdefault = column.default;
                await tablesDB.createIntegerColumn(params);
            } else if (column.type === 'boolean') {
                if (column.default !== undefined) params.xdefault = column.default;
                await tablesDB.createBooleanColumn(params);
            } else if (column.type === 'datetime') {
                if (column.default !== undefined) params.xdefault = column.default;
                await tablesDB.createDatetimeColumn(params);
            } else {
                throw new Error(`Unsupported column type ${column.type}`);
            }
        }
    } catch (error) {
        if (!isConflict(error) && !/already exists/i.test(error?.message || '')) throw error;
    }
}

async function waitForColumns(tableId, keys) {
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline) {
        const response = await tablesDB.listColumns({
            databaseId: DB_ID,
            tableId,
            queries: [Query.limit(200)],
        });
        const columns = response.columns || [];
        const ready = keys.every((key) => {
            const found = columns.find((column) => column.key === key);
            return found && ['available', 'stuck', 'failed'].includes(found.status);
        });
        if (ready) return;
        await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    console.warn(`Timed out waiting for columns on ${tableId}`);
}

async function ensureIndex(tableId, index) {
    try {
        await tablesDB.createIndex({
            databaseId: DB_ID,
            tableId,
            key: index.key,
            type: index.type,
            columns: index.attributes,
            orders: index.attributes.map(() => 'asc'),
        });
    } catch (error) {
        if (!isConflict(error) && !/already exists/i.test(error?.message || '')) {
            console.warn(`Index ${tableId}.${index.key} skipped: ${error?.message || error}`);
        }
    }
}

async function ensureSettings() {
    try {
        await tablesDB.createRow({
            databaseId: DB_ID,
            tableId: 'configs',
            rowId: 'site',
            data: {
                site_name: 'Explainer',
                maintenance_mode: false,
                breaking_news_active: false,
                breaking_news_text: '',
            },
        });
        console.log('Created settings row configs/site');
    } catch (error) {
        if (!isConflict(error)) {
            console.warn('Settings row skipped:', error?.message || error);
        }
    }
}

async function seedAdminIfRequested() {
    const email = process.env.SEED_ADMIN_EMAIL;
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (!email || !password) return;
    const name = process.env.SEED_ADMIN_NAME || 'Newsroom Admin';
    const normalizedEmail = email.trim().toLowerCase();

    try {
        let userId;
        const existing = await users.list({ queries: [Query.equal('email', normalizedEmail)] });
        if (existing.users?.length) {
            userId = existing.users[0].$id;
            console.log(`Admin user ${normalizedEmail} already exists`);
        } else {
            const created = await users.create({
                userId: ID.unique(),
                email: normalizedEmail,
                password,
                name,
            });
            userId = created.$id;
            console.log(`Created admin user ${normalizedEmail}`);
        }

        const profileCheck = await tablesDB.listRows({
            databaseId: DB_ID,
            tableId: 'profiles',
            queries: [Query.equal('userId', userId), Query.limit(1)],
        });
        if (!profileCheck.rows?.length) {
            await tablesDB.createRow({
                databaseId: DB_ID,
                tableId: 'profiles',
                rowId: ID.unique(),
                data: {
                    userId,
                    email: normalizedEmail,
                    name,
                    role: 'superadmin',
                    status: 'active',
                    categories: '[]',
                },
            });
            console.log('Created superadmin profile');
        }

        try {
            await teams.createMembership({
                teamId: TEAM_ID,
                roles: ['superadmin'],
                email: normalizedEmail,
                userId,
                name,
            });
            console.log('Added admin to editors team');
        } catch (error) {
            if (!isConflict(error)) console.warn('Team membership skipped:', error?.message || error);
        }
    } catch (error) {
        console.error('Failed to seed admin:', error?.message || error);
    }
}

async function main() {
    console.log(`Provisioning Appwrite project ${PROJECT_ID} (database: ${DB_ID}, bucket: ${BUCKET_ID}, team: ${TEAM_ID})`);
    await ensureDatabase();
    await ensureBucket();
    await ensureTeam();

    for (const collection of collections) {
        await ensureTable(collection);
        for (const column of collection.attributes) {
            await ensureColumn(collection.id, column);
        }
        await waitForColumns(collection.id, collection.attributes.map((column) => column.key));
        for (const index of collection.indexes) {
            await ensureIndex(collection.id, index);
        }
        console.log(`  ✓ ${collection.id} (${collection.attributes.length} columns, ${collection.indexes.length} indexes)`);
    }

    await ensureSettings();
    await seedAdminIfRequested();
    console.log('Appwrite setup complete.');
}

main().catch((error) => {
    console.error('Setup failed:', error);
    process.exit(1);
});
