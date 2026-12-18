package com.booknookapp
import org.junit.Assert.*
import org.junit.Test
class ReaderNavigationTest {
    @Test fun validPage(){assertEquals(125,ReaderNavigation.page("125",320));assertEquals(1,ReaderNavigation.page(" 1 ",320));assertEquals(320,ReaderNavigation.page("320",320))}
    @Test fun invalidPage(){listOf("","0","321","-1","1.5","abc","9999999999999999999").forEach{assertNull(ReaderNavigation.page(it,320))}}
}
