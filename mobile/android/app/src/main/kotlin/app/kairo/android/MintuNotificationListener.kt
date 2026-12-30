package app.kairo.android

import android.app.Notification
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.util.concurrent.ConcurrentHashMap

object MintuNotificationBus {
    @Volatile
    var instance: MintuNotificationListener? = null

    @Volatile
    var listener: ((appName: String, title: String, body: String, key: String, canReply: Boolean) -> Unit)? = null

    @Volatile
    var callListener: ((state: String, caller: String) -> Unit)? = null

    val replyActions = ConcurrentHashMap<String, Notification.Action>()

    fun reply(key: String, text: String): Boolean {
        val svc = instance ?: return false
        val action = replyActions[key] ?: return false
        val remoteInputs = action.remoteInputs ?: return false
        if (remoteInputs.isEmpty()) return false
        return try {
            val intent = Intent()
            val bundle = Bundle()
            for (ri in remoteInputs) {
                bundle.putCharSequence(ri.resultKey, text)
            }
            RemoteInput.addResultsToIntent(remoteInputs, intent, bundle)
            action.actionIntent.send(svc.applicationContext, 0, intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun dismiss(key: String): Boolean {
        val svc = instance ?: return false
        return try {
            replyActions.remove(key)
            svc.cancelNotification(key)
            true
        } catch (_: Exception) {
            false
        }
    }
}

class MintuNotificationListener : NotificationListenerService() {
    override fun onListenerConnected() {
        super.onListenerConnected()
        MintuNotificationBus.instance = this
    }

    override fun onListenerDisconnected() {
        if (MintuNotificationBus.instance === this) {
            MintuNotificationBus.instance = null
        }
        super.onListenerDisconnected()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn != null) {
            MintuNotificationBus.replyActions.remove(sbn.key)
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        if (sbn.packageName == packageName) return
        val notif = sbn.notification ?: return
        val extras = notif.extras ?: return

        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val body = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()

        // Detect incoming phone call for Call Sync auto-pause
        if (notif.category == Notification.CATEGORY_CALL) {
            val caller = title.ifEmpty { body.ifEmpty { "Incoming call" } }
            MintuNotificationBus.callListener?.invoke("ringing", caller)
            return
        }

        if (sbn.isOngoing) return
        if (title.isEmpty() && body.isEmpty()) return

        val appName = try {
            val ai = packageManager.getApplicationInfo(sbn.packageName, 0)
            packageManager.getApplicationLabel(ai).toString()
        } catch (_: Exception) {
            sbn.packageName
        }

        var canReply = false
        val actions = notif.actions
        if (actions != null) {
            for (act in actions) {
                if (act.remoteInputs != null && act.remoteInputs.isNotEmpty()) {
                    MintuNotificationBus.replyActions[sbn.key] = act
                    canReply = true
                    break
                }
            }
            if (MintuNotificationBus.replyActions.size > 40) {
                MintuNotificationBus.replyActions.clear()
            }
        }

        MintuNotificationBus.listener?.invoke(appName, title, body, sbn.key, canReply)
    }
}
