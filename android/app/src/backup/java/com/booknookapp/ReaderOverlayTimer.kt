package com.booknookapp

/** UI-only timer; it never changes reader position or reading tracking. */
internal class ReaderOverlayTimer(
    private val schedule: (Runnable, Long) -> Unit,
    private val cancel: (Runnable) -> Unit,
    private val render: (Boolean) -> Unit
) {
    companion object { const val DELAY_MS = 3500L }
    var visible = true
        private set
    private var disposed = false
    private var held = false
    private val hide = Runnable { if (!disposed) { visible = false; render(false) } }
    fun show() { if (disposed) return; visible = true; render(true); interact() }
    fun toggle() { if (disposed) return; if (visible) { cancel(hide); visible = false; render(false) } else show() }
    fun hold() { held = true; cancel(hide) }
    fun release() { held = false; interact() }
    fun interact() { cancel(hide); if (!disposed && visible && !held) schedule(hide, DELAY_MS) }
    fun dispose() { disposed = true; cancel(hide) }
}
