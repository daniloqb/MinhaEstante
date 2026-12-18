package com.booknookapp

import kotlin.math.*

/** The whole visible set must fit together; individually bounded pages can still evict each other forever. */
internal object PdfPageRenderBudget {
    const val CACHE_BYTES = 12 * 1024 * 1024
    const val MAX_BITMAP_PIXELS = 2_500_000
    private const val VISIBLE_PIXELS = (CACHE_BYTES - 1024 * 1024) / 4

    data class Size(val width:Int, val height:Int) {
        val bytes:Long get() = width.toLong() * height * 4
    }

    fun plan(pages:List<Pair<Int,Int>>, requestedWidth:Int):List<Size> {
        require(pages.isNotEmpty() && requestedWidth > 0)
        require(pages.all { it.first > 0 && it.second > 0 })
        fun height(width:Int, page:Pair<Int,Int>) =
            max(1, (width.toDouble() * page.second / page.first).roundToInt())
        // Reserve the minimum geometry first, including very narrow/tall pages.
        val minimum = pages.map { height(1, it) }
        val minimumTotal = minimum.sumOf { it.toLong() }
        require(minimumTotal <= VISIBLE_PIXELS && minimum.all { it <= MAX_BITMAP_PIXELS })
        val extra = (VISIBLE_PIXELS - minimumTotal) / pages.size
        return pages.mapIndexed { index, page ->
            val pixels = min(MAX_BITMAP_PIXELS.toLong(), minimum[index] + extra)
            var width = min(min(requestedWidth, 1600),
                sqrt(pixels.toDouble() * page.first / page.second).toInt()).coerceAtLeast(1)
            var h = height(width, page)
            while (width > 1 && width.toLong() * h > pixels) { width--; h = height(width, page) }
            Size(width, h)
        }
    }
}
