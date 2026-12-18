package com.booknookapp

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.UUID

/** Real native identity/SQLite snapshot against an EXPLICIT existing source; SAF is tested through the app flow. */
@RunWith(AndroidJUnit4::class)
class SyntheticExportCatalogInstrumentedTest {
    @Test(timeout=60000) fun reopensExistingSourceAndRejectsUnknownIdentityWithoutCreatingIt() {
        val id=InstrumentationRegistry.getArguments().getString("syntheticTargetId")
            ?: throw AssertionError("Explicit syntheticTargetId required")
        SyntheticExportPolicy.target(id)
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        assertEquals(SyntheticExportPolicy.PACKAGE,context.packageName)
        val source=SyntheticExportCatalog.identity(context,id)
        val first=SyntheticExportCatalog.nativeSnapshot(source.database)
        assertTrue(first.getValue("books").isNotEmpty());assertTrue(first.getValue("book_attachments").isNotEmpty())
        val second=SyntheticExportCatalog.nativeSnapshot(source.database)
        assertEquals(SyntheticExportCatalog.canonical(org.json.JSONObject(first.mapValues {org.json.JSONArray(it.value)})),
            SyntheticExportCatalog.canonical(org.json.JSONObject(second.mapValues {org.json.JSONArray(it.value)})))
        val other=UUID.randomUUID().toString()
        val path=context.getDatabasePath(BackupRestoreDatabase.name(other)+"SQLite.db")
        val root=File(context.filesDir,"restore-synthetic-v1/$other")
        assertFalse(path.exists());assertFalse(root.exists())
        try {SyntheticExportCatalog.identity(context,other);fail("Missing target must fail")}
        catch(e:BackupZipProof.Failure){assertEquals("ISOLATION_REQUIRED",e.code)}
        assertFalse(path.exists());assertFalse(root.exists())
    }
}
