package com.booknookapp

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.*

/** Pure sizing/cache-pressure regressions. Does not exercise Android Canvas, PdfRenderer or SAF. */
class PdfPageRenderBudgetTest {
    private val a4 = Pair(595,842)

    private fun redrawMisses(pages:List<PdfPageRenderBudget.Size>):Int {
        val cache = LinkedHashMap<Int,PdfPageRenderBudget.Size>(16,0.75f,true)
        var misses = 0
        repeat(20) {
            pages.forEachIndexed { index, size ->
                if(cache[index] == null) {
                    misses++
                    cache[index] = size
                    while(cache.values.sumOf { it.bytes } > PdfPageRenderBudget.CACHE_BYTES) {
                        val oldest = cache.entries.iterator(); oldest.next(); oldest.remove()
                    }
                }
            }
        }
        return misses
    }

    @Test fun twoVisibleA4PagesStopEvictingEachOtherOnEveryRedraw() {
        val previous = PdfPageRenderBudget.Size(1080,(1080.0*842/595).roundToInt())
        assertTrue(previous.bytes*2 > PdfPageRenderBudget.CACHE_BYTES)
        assertEquals(40,redrawMisses(listOf(previous,previous)))
        val planned = PdfPageRenderBudget.plan(listOf(a4,a4),1080)
        assertEquals(2,redrawMisses(planned))
    }

    @Test fun zoomAndMixedPageGeometriesFitTheWholeViewportAndEachBitmap() {
        for(count in listOf(1,2,3,8,40)) for(width in listOf(320,1080,1600,4800)) {
            val pages = List(count) { if(it%2==0) a4 else Pair(1200,400) }
            val planned = PdfPageRenderBudget.plan(pages,width)
            assertTrue(planned.sumOf { it.bytes } <= PdfPageRenderBudget.CACHE_BYTES)
            planned.forEachIndexed { index, size ->
                assertTrue(size.width in 1..min(width,1600))
                assertEquals(max(1,(size.width.toDouble()*pages[index].second/pages[index].first).roundToInt()),size.height)
                assertTrue(size.bytes <= PdfPageRenderBudget.MAX_BITMAP_PIXELS*4L)
            }
            assertEquals(count,redrawMisses(planned))
        }
    }

    @Test fun roundingNeverPushesTheVisibleSetOverBudget() {
        val pages = (1..300).map { Pair(it,1701-it) }
        val planned = PdfPageRenderBudget.plan(pages,1600)
        assertTrue(planned.sumOf { it.bytes } <= PdfPageRenderBudget.CACHE_BYTES)
        assertTrue(planned.all { it.width > 0 && it.height > 0 })
    }

    @Test fun minimumGeometryOfVeryNarrowPagesIsReservedBeforeSharingTheBudget() {
        val pages = listOf(Pair(1,5000)) + List(1000) { Pair(10000,1) }
        val planned = PdfPageRenderBudget.plan(pages,1080)
        assertEquals(1,planned.first().width)
        assertEquals(5000,planned.first().height)
        assertTrue(planned.sumOf { it.bytes } <= PdfPageRenderBudget.CACHE_BYTES)
    }

    @Test fun smallPagesRetainRequestedResolutionAndPlansRemainStable() {
        val pages = listOf(a4,a4)
        val plan = PdfPageRenderBudget.plan(pages,320)
        assertTrue(plan.all { it.width == 320 })
        repeat(20) { assertEquals(plan,PdfPageRenderBudget.plan(pages,320)) }
    }
}
