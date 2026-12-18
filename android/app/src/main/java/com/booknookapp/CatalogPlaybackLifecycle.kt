package com.booknookapp

/** Optional playback barrier. Implemented only by the experimental audio service.
 * Call outside catalog/storage monitors so its final checkpoint can drain safely. */
internal object CatalogPlaybackLifecycle {
    @Volatile var stopAndCheckpoint: (() -> Unit)? = null
    fun beforeSwitch() { stopAndCheckpoint?.invoke() }
    val readerLeases=java.util.concurrent.atomic.AtomicInteger()
}
