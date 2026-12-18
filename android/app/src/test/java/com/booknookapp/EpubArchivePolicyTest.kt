package com.booknookapp
import org.junit.Assert.*
import org.junit.Test
/** Pure admission rules, not a WebView/SAF test. */
class EpubArchivePolicyTest {
    @Test fun onlyContainedUnambiguousPathsAreAccepted(){
        for(path in listOf("META-INF/container.xml","OEBPS/Text/chapter 1.xhtml","OPS/images/cover.png"))assertTrue(EpubArchivePolicy.path(path))
        for(path in listOf("../private","/absolute","OPS/../private","OPS//file","OPS/./file","OPS\\file","file:secret","OPS/%2e%2e/private","OPS/evil\u0000.xml"))assertFalse(EpubArchivePolicy.path(path))
    }
    @Test fun decompressionHasPerEntryAndExpansionCeilings(){
        assertTrue(EpubArchivePolicy.entry(1024,100));assertFalse(EpubArchivePolicy.entry(-1,10))
        assertFalse(EpubArchivePolicy.entry(EpubArchivePolicy.ENTRY_LIMIT+1,1000000));assertFalse(EpubArchivePolicy.entry(1000000,1))
    }
}
