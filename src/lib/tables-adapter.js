/**
 * Compatibility wrapper exposing the legacy Appwrite Databases method names
 * (listDocuments/getDocument/createDocument/updateDocument/deleteDocument)
 * on top of the TablesDB API (tables/columns/rows).
 */
export function createDatabasesAdapter(tablesDB) {
    return {
        async listDocuments(databaseId, collectionId, queries = []) {
            const response = await tablesDB.listRows({
                databaseId,
                tableId: collectionId,
                queries,
            });
            const documents = response.rows || [];
            return {
                ...response,
                documents,
                total: Number(response.total ?? documents.length),
            };
        },

        getDocument(databaseId, collectionId, documentId, queries) {
            return tablesDB.getRow({
                databaseId,
                tableId: collectionId,
                rowId: documentId,
                queries,
            });
        },

        createDocument(databaseId, collectionId, documentId, data, permissions) {
            return tablesDB.createRow({
                databaseId,
                tableId: collectionId,
                rowId: documentId,
                data,
                permissions,
            });
        },

        updateDocument(databaseId, collectionId, documentId, data) {
            return tablesDB.updateRow({
                databaseId,
                tableId: collectionId,
                rowId: documentId,
                data,
            });
        },

        deleteDocument(databaseId, collectionId, documentId) {
            return tablesDB.deleteRow({
                databaseId,
                tableId: collectionId,
                rowId: documentId,
            });
        },
    };
}
