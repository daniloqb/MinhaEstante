package com.booknookapp

import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.LinearLayout

/** Overlay bars keep the reading viewport fixed while their visibility changes. */
internal class ReaderControlsOverlay(private val activity: Activity, handler: Handler) {
    private val bars = mutableListOf<View>()
    val timer = ReaderOverlayTimer(
        { task, delay -> handler.postDelayed(task, delay); Unit },
        { handler.removeCallbacks(it) },
        { visible -> bars.forEach { it.visibility = if (visible) View.VISIBLE else View.INVISIBLE } }
    )
    fun bar() = object : LinearLayout(activity) {
        override fun dispatchTouchEvent(event: MotionEvent): Boolean {
            if (event.actionMasked == MotionEvent.ACTION_DOWN) timer.hold()
            val handled = super.dispatchTouchEvent(event)
            if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) timer.release()
            return handled
        }
        override fun dispatchKeyEvent(event: KeyEvent): Boolean {
            if (event.action == KeyEvent.ACTION_DOWN) timer.hold() else timer.release()
            return super.dispatchKeyEvent(event)
        }
    }.apply {
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(4), dp(4), dp(4), dp(4))
        background = GradientDrawable().apply { setColor(Color.argb(224, 43, 33, 26)); cornerRadius = dp(12).toFloat() }
        elevation = dp(6).toFloat()
        bars.add(this)
    }
    fun dp(value: Int) = (value * activity.resources.displayMetrics.density).toInt()
}

/** Keep reading and controls inside system bars, gesture navigation and display cutouts. */
internal fun View.applyReaderSafeInsets() {
    setOnApplyWindowInsetsListener { view, insets ->
        val cutout = if (android.os.Build.VERSION.SDK_INT >= 28) insets.displayCutout else null
        view.setPadding(
            maxOf(insets.systemWindowInsetLeft, cutout?.safeInsetLeft ?: 0),
            maxOf(insets.systemWindowInsetTop, cutout?.safeInsetTop ?: 0),
            maxOf(insets.systemWindowInsetRight, cutout?.safeInsetRight ?: 0),
            maxOf(insets.systemWindowInsetBottom, cutout?.safeInsetBottom ?: 0)
        )
        insets
    }
}

/** Return from the app's reusable HTML form without dismissing/recreating the reader window. */
internal fun android.app.Dialog.resumeAfterEntry(appWebView: View) {
    val input = context.getSystemService(android.content.Context.INPUT_METHOD_SERVICE) as? android.view.inputmethod.InputMethodManager
    input?.hideSoftInputFromWindow(appWebView.windowToken, 0)
    show()
}
