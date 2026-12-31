package app.kairo.android

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.os.Build
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

object KairoRemoteInputBus {
    @Volatile
    var instance: KairoRemoteInputService? = null

    fun isActive(): Boolean = instance != null

    fun tapNormalized(xPct: Double, yPct: Double): Boolean = instance?.performTapNorm(xPct, yPct) ?: false
    fun swipeNormalized(x1: Double, y1: Double, x2: Double, y2: Double): Boolean =
        instance?.performSwipeNorm(x1, y1, x2, y2) ?: false
    fun globalBack(): Boolean = instance?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK) ?: false
    fun globalHome(): Boolean = instance?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME) ?: false
    fun globalRecents(): Boolean = instance?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_RECENTS) ?: false
    fun typeText(text: String): Boolean = instance?.typeIntoFocused(text) ?: false
}

class KairoRemoteInputService : AccessibilityService() {
    override fun onServiceConnected() {
        super.onServiceConnected()
        KairoRemoteInputBus.instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {}
    override fun onInterrupt() {}

    override fun onDestroy() {
        if (KairoRemoteInputBus.instance === this) {
            KairoRemoteInputBus.instance = null
        }
        super.onDestroy()
    }

    fun performTapNorm(xPct: Double, yPct: Double): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        val dm = resources.displayMetrics
        val x = (xPct.coerceIn(0.0, 1.0) * dm.widthPixels).toFloat()
        val y = (yPct.coerceIn(0.0, 1.0) * dm.heightPixels).toFloat()
        val p = Path().apply { moveTo(x, y) }
        val stroke = GestureDescription.StrokeDescription(p, 0L, 45L)
        return dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    fun performSwipeNorm(x1: Double, y1: Double, x2: Double, y2: Double): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        val dm = resources.displayMetrics
        val sx = (x1.coerceIn(0.0, 1.0) * dm.widthPixels).toFloat()
        val sy = (y1.coerceIn(0.0, 1.0) * dm.heightPixels).toFloat()
        val ex = (x2.coerceIn(0.0, 1.0) * dm.widthPixels).toFloat()
        val ey = (y2.coerceIn(0.0, 1.0) * dm.heightPixels).toFloat()
        val p = Path().apply {
            moveTo(sx, sy)
            lineTo(ex, ey)
        }
        val stroke = GestureDescription.StrokeDescription(p, 0L, 260L)
        return dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    fun typeIntoFocused(text: String): Boolean {
        val focused = rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return false
        val cur = focused.text?.toString() ?: ""
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, cur + text)
        }
        return focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }
}
