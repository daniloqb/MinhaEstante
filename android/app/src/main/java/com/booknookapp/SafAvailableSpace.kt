package com.booknookapp

import android.content.ContentResolver
import android.net.Uri
import android.provider.DocumentsContract

/** Use provider root quota only when its relationship with the selected document is proven.
 * Pipes/cloud cache descriptors cannot establish external free space. Unknown stays unknown. */
internal object SafAvailableSpace {
    fun read(resolver: ContentResolver, document: Uri): Long? = runCatching {
        val authority = document.authority ?: return null
        val id = DocumentsContract.getDocumentId(document)
        resolver.query(DocumentsContract.buildRootsUri(authority), arrayOf(
            DocumentsContract.Root.COLUMN_DOCUMENT_ID, DocumentsContract.Root.COLUMN_AVAILABLE_BYTES), null, null, null)?.use { cursor ->
            while(cursor.moveToNext()) {
                if(cursor.isNull(0) || cursor.isNull(1)) continue
                val rootId = cursor.getString(0)
                val root = DocumentsContract.buildDocumentUri(authority, rootId)
                if(id == rootId || DocumentsContract.isChildDocument(resolver, root, document))
                    return cursor.getLong(1).takeIf { it >= 0 }
            }
        }
        null
    }.getOrNull()
}
