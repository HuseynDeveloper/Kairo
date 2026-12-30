package app.kairo.android

import android.Manifest
import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.util.Size
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class MainActivity : FlutterActivity() {
    private val channelName = "app.kairo.android/native"
    private val reqPhotosPerm = 4810
    private val reqCapturePhoto = 4811
    private val reqOcrPhoto = 4812
    private var methodChannel: MethodChannel? = null
    private var activeRingtone: Ringtone? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var stopAlarmRunnable: Runnable? = null
    private var pendingCaptureUri: Uri? = null
    private var pendingOcrUri: Uri? = null

    private val allowedFolders = setOf("Download", "DCIM", "Documents", "Pictures")

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName)
        methodChannel = channel

        MintuNotificationBus.listener = { appName, title, body, key, canReply ->
            mainHandler.post {
                methodChannel?.invokeMethod(
                    "onNotification",
                    mapOf(
                        "app_name" to appName,
                        "title" to title,
                        "body" to body,
                        "key" to key,
                        "can_reply" to canReply
                    )
                )
            }
        }

        MintuNotificationBus.callListener = { state, caller ->
            mainHandler.post {
                methodChannel?.invokeMethod("onCallState", mapOf("state" to state, "caller" to caller))
            }
        }

        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "getDeviceInfo" -> result.success(readDeviceInfo())
                "startAlarm" -> {
                    val seconds = (call.argument<Int>("duration_sec") ?: 15).coerceIn(3, 30)
                    result.success(startAlarm(seconds))
                }
                "stopAlarm" -> {
                    stopAlarm()
                    result.success(true)
                }
                "lockPhone" -> result.success(lockPhoneNow())
                "requestDeviceAdmin" -> {
                    requestDeviceAdmin()
                    result.success(true)
                }
                "openNotificationSettings" -> {
                    openNotificationSettings()
                    result.success(true)
                }
                "requestPhotosPermission" -> {
                    requestPhotosPermission()
                    result.success(true)
                }
                "openUrl" -> {
                    val url = call.argument<String>("url") ?: ""
                    result.success(openSafeUrl(url))
                }
                "replyNotification" -> {
                    val key = call.argument<String>("key") ?: ""
                    val text = call.argument<String>("text") ?: ""
                    result.success(MintuNotificationBus.reply(key, text))
                }
                "dismissNotification" -> {
                    val key = call.argument<String>("key") ?: ""
                    result.success(MintuNotificationBus.dismiss(key))
                }
                "listRecentPhotos" -> {
                    val limit = (call.argument<Int>("limit") ?: 18).coerceIn(1, 24)
                    Thread {
                        val payload = queryRecentPhotos(limit)
                        mainHandler.post { result.success(payload) }
                    }.start()
                }
                "readPhotoBytes" -> {
                    val idStr = call.argument<String>("id") ?: ""
                    Thread {
                        val bytes = readPhotoById(idStr)
                        mainHandler.post { result.success(bytes) }
                    }.start()
                }
                "listPhoneFolder" -> {
                    val dir = call.argument<String>("dir") ?: "Download"
                    result.success(listSafeFolder(dir))
                }
                "readSafeFileBytes" -> {
                    val relPath = call.argument<String>("path") ?: ""
                    Thread {
                        val bytes = readSafeFile(relPath)
                        mainHandler.post { result.success(bytes) }
                    }.start()
                }
                "capturePhotoForPc" -> {
                    result.success(launchContinuityCamera(reqCapturePhoto))
                }
                "scanTextOcrForPc" -> {
                    result.success(launchContinuityCamera(reqOcrPhoto))
                }
                "saveToDownloads" -> {
                    val name = call.argument<String>("name") ?: "mintu-file.bin"
                    val bytes = call.argument<ByteArray>("bytes")
                    if (bytes == null) {
                        result.error("NO_DATA", "Missing file bytes", null)
                    } else {
                        try {
                            result.success(saveBytesToDownloads(name, bytes))
                        } catch (e: Exception) {
                            result.error("SAVE_ERR", e.message, null)
                        }
                    }
                }
                "hmacSha256" -> {
                    val keyHex = call.argument<String>("keyHex") ?: ""
                    val message = call.argument<String>("message") ?: ""
                    try {
                        result.success(computeHmacSha256(keyHex, message))
                    } catch (e: Exception) {
                        result.error("CRYPTO_ERR", e.message, null)
                    }
                }
                "aesGcmEncrypt" -> {
                    val keyHex = call.argument<String>("keyHex") ?: ""
                    val aad = call.argument<String>("aad") ?: ""
                    val plaintext = call.argument<String>("plaintext") ?: ""
                    try {
                        result.success(aesGcmEncrypt(keyHex, aad, plaintext))
                    } catch (e: Exception) {
                        result.error("CRYPTO_ERR", e.message, null)
                    }
                }
                "aesGcmDecrypt" -> {
                    val keyHex = call.argument<String>("keyHex") ?: ""
                    val aad = call.argument<String>("aad") ?: ""
                    val ivB64 = call.argument<String>("iv") ?: ""
                    val ctB64 = call.argument<String>("ct") ?: ""
                    try {
                        result.success(aesGcmDecrypt(keyHex, aad, ivB64, ctB64))
                    } catch (e: Exception) {
                        result.error("CRYPTO_ERR", e.message, null)
                    }
                }
                "saveSavedPc" -> {
                    val json = call.argument<String>("json") ?: ""
                    try {
                        File(filesDir, "mintu_saved_pc.json").writeText(json, Charsets.UTF_8)
                        result.success(true)
                    } catch (e: Exception) {
                        result.error("IO_ERR", e.message, null)
                    }
                }
                "loadSavedPc" -> {
                    val f = File(filesDir, "mintu_saved_pc.json")
                    result.success(if (f.exists()) f.readText(Charsets.UTF_8) else "")
                }
                else -> result.notImplemented()
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == reqCapturePhoto && resultCode == Activity.RESULT_OK) {
            val uri = pendingCaptureUri
            pendingCaptureUri = null
            if (uri != null) {
                Thread {
                    try {
                        val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                        if (bytes != null && bytes.isNotEmpty()) {
                            val name = "KairoCam_${System.currentTimeMillis()}.jpg"
                            mainHandler.post {
                                methodChannel?.invokeMethod(
                                    "onCapturedPhoto",
                                    mapOf("name" to name, "bytes" to bytes)
                                )
                            }
                        }
                    } catch (_: Exception) {
                    }
                }.start()
            }
        } else if (requestCode == reqOcrPhoto && resultCode == Activity.RESULT_OK) {
            val uri = pendingOcrUri
            pendingOcrUri = null
            if (uri != null) {
                try {
                    val img = InputImage.fromFilePath(this, uri)
                    val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
                    recognizer.process(img)
                        .addOnSuccessListener { visionText ->
                            val extracted = visionText.text.trim()
                            methodChannel?.invokeMethod("onOcrText", mapOf("text" to extracted))
                        }
                        .addOnFailureListener {
                            methodChannel?.invokeMethod("onOcrText", mapOf("text" to ""))
                        }
                } catch (_: Exception) {
                }
            }
        }
    }

    override fun onDestroy() {
        MintuNotificationBus.listener = null
        MintuNotificationBus.callListener = null
        stopAlarm()
        super.onDestroy()
    }

    private fun hasPhotosPermission(): Boolean {
        val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_IMAGES
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED
    }

    private fun requestPhotosPermission() {
        val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_IMAGES
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        requestPermissions(arrayOf(perm), reqPhotosPerm)
    }

    private fun openSafeUrl(raw: String): Boolean {
        val trimmed = raw.trim()
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return false
        return try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(trimmed)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun launchContinuityCamera(reqCode: Int): Boolean {
        return try {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, "KairoCam_${System.currentTimeMillis()}.jpg")
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
            }
            val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                ?: return false
            if (reqCode == reqOcrPhoto) pendingOcrUri = uri else pendingCaptureUri = uri
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
            }
            startActivityForResult(intent, reqCode)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun queryRecentPhotos(limit: Int): Map<String, Any> {
        if (!hasPhotosPermission()) return mapOf("total" to 0, "items" to emptyList<Any>())
        val items = mutableListOf<Map<String, Any>>()
        var total = 0
        try {
            val proj = arrayOf(
                MediaStore.Images.Media._ID,
                MediaStore.Images.Media.DISPLAY_NAME,
                MediaStore.Images.Media.SIZE,
                MediaStore.Images.Media.DATE_MODIFIED
            )
            contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                proj,
                null,
                null,
                "${MediaStore.Images.Media.DATE_MODIFIED} DESC"
            )?.use { cursor ->
                total = cursor.count
                val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
                val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE)
                val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_MODIFIED)
                while (cursor.moveToNext() && items.size < limit) {
                    val id = cursor.getLong(idCol)
                    val name = cursor.getString(nameCol) ?: "photo_$id.jpg"
                    val size = cursor.getLong(sizeCol)
                    val dateTs = cursor.getLong(dateCol) * 1000L
                    val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
                    val thumbB64 = try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            val bmp = contentResolver.loadThumbnail(uri, Size(180, 180), null)
                            val baos = ByteArrayOutputStream()
                            bmp.compress(Bitmap.CompressFormat.JPEG, 65, baos)
                            bmp.recycle()
                            Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                        } else {
                            ""
                        }
                    } catch (_: Exception) {
                        ""
                    }
                    if (thumbB64.isNotEmpty()) {
                        items.add(
                            mapOf(
                                "id" to id.toString(),
                                "name" to name,
                                "size" to size,
                                "date_ts" to dateTs,
                                "thumb_b64" to thumbB64
                            )
                        )
                    }
                }
            }
        } catch (_: Exception) {
        }
        return mapOf("total" to total, "items" to items)
    }

    private fun readPhotoById(idStr: String): ByteArray? {
        val id = idStr.toLongOrNull() ?: return null
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        return try {
            contentResolver.openInputStream(uri)?.use { it.readBytes() }
        } catch (_: Exception) {
            null
        }
    }

    private fun listSafeFolder(dirName: String): Map<String, Any> {
        val safeDir = if (allowedFolders.contains(dirName)) dirName else "Download"
        val items = mutableListOf<Map<String, Any>>()
        try {
            val base = Environment.getExternalStoragePublicDirectory(
                when (safeDir) {
                    "DCIM" -> Environment.DIRECTORY_DCIM
                    "Documents" -> Environment.DIRECTORY_DOCUMENTS
                    "Pictures" -> Environment.DIRECTORY_PICTURES
                    else -> Environment.DIRECTORY_DOWNLOADS
                }
            )
            val list = base.listFiles()?.sortedByDescending { it.lastModified() } ?: emptyList()
            for (f in list.take(60)) {
                if (f.name.startsWith(".")) continue
                items.add(
                    mapOf(
                        "name" to f.name,
                        "path" to "$safeDir/${f.name}",
                        "is_dir" to f.isDirectory,
                        "size" to if (f.isFile) f.length() else 0L,
                        "date_ts" to f.lastModified()
                    )
                )
            }
        } catch (_: Exception) {
        }
        return mapOf("dir" to safeDir, "total" to items.size, "items" to items)
    }

    private fun readSafeFile(relPath: String): ByteArray? {
        val parts = relPath.split("/", limit = 2)
        if (parts.size != 2 || !allowedFolders.contains(parts[0])) return null
        val fileName = parts[1]
        if (fileName.contains("..") || fileName.contains("/") || fileName.contains("\\")) return null
        val base = Environment.getExternalStoragePublicDirectory(
            when (parts[0]) {
                "DCIM" -> Environment.DIRECTORY_DCIM
                "Documents" -> Environment.DIRECTORY_DOCUMENTS
                "Pictures" -> Environment.DIRECTORY_PICTURES
                else -> Environment.DIRECTORY_DOWNLOADS
            }
        )
        val target = File(base, fileName)
        if (!target.canonicalPath.startsWith(base.canonicalPath + File.separator)) return null
        if (!target.isFile || target.length() > 50 * 1024 * 1024) return null
        return try {
            target.readBytes()
        } catch (_: Exception) {
            null
        }
    }

    private fun hexToBytes(hex: String): ByteArray {
        val clean = hex.trim()
        val len = clean.length
        val data = ByteArray(len / 2)
        var i = 0
        while (i < len) {
            data[i / 2] = ((Character.digit(clean[i], 16) shl 4) + Character.digit(clean[i + 1], 16)).toByte()
            i += 2
        }
        return data
    }

    private fun bytesToHex(bytes: ByteArray): String {
        val sb = StringBuilder(bytes.size * 2)
        for (b in bytes) sb.append(String.format("%02x", b))
        return sb.toString()
    }

    private fun computeHmacSha256(keyHex: String, message: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(hexToBytes(keyHex), "HmacSHA256"))
        return bytesToHex(mac.doFinal(message.toByteArray(Charsets.UTF_8)))
    }

    private fun aesGcmEncrypt(keyHex: String, aad: String, plaintext: String): Map<String, String> {
        val keyBytes = hexToBytes(keyHex)
        val iv = ByteArray(12)
        SecureRandom().nextBytes(iv)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(keyBytes, "AES"), GCMParameterSpec(128, iv))
        cipher.updateAAD(aad.toByteArray(Charsets.UTF_8))
        val ctWithTag = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        return mapOf(
            "iv" to Base64.encodeToString(iv, Base64.NO_WRAP),
            "ct" to Base64.encodeToString(ctWithTag, Base64.NO_WRAP)
        )
    }

    private fun aesGcmDecrypt(keyHex: String, aad: String, ivB64: String, ctB64: String): String {
        val keyBytes = hexToBytes(keyHex)
        val iv = Base64.decode(ivB64, Base64.DEFAULT)
        val ctWithTag = Base64.decode(ctB64, Base64.DEFAULT)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(keyBytes, "AES"), GCMParameterSpec(128, iv))
        cipher.updateAAD(aad.toByteArray(Charsets.UTF_8))
        return String(cipher.doFinal(ctWithTag), Charsets.UTF_8)
    }

    private fun readDeviceInfo(): Map<String, Any> {
        val intent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val pct = if (level >= 0 && scale > 0) ((level * 100) / scale) else 100
        val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL

        val manuf = Build.MANUFACTURER?.trim().orEmpty()
        val model = Build.MODEL?.trim().orEmpty()
        val displayName = when {
            model.isEmpty() -> "Android Phone"
            manuf.isNotEmpty() && !model.startsWith(manuf, ignoreCase = true) -> "$manuf $model"
            else -> model
        }

        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val adminComp = ComponentName(this, MintuDeviceAdminReceiver::class.java)
        val isAdmin = dpm.isAdminActive(adminComp)

        val enabledListeners = Settings.Secure.getString(
            contentResolver,
            "enabled_notification_listeners"
        ).orEmpty()
        val notifEnabled = enabledListeners.contains(packageName)

        return mapOf(
            "model" to displayName,
            "battery" to pct,
            "isCharging" to charging,
            "isAdminActive" to isAdmin,
            "isNotifListenerEnabled" to notifEnabled,
            "hasPhotosPermission" to hasPhotosPermission()
        )
    }

    private fun startAlarm(durationSec: Int): Boolean {
        return try {
            stopAlarm()
            val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            audioManager.setStreamVolume(AudioManager.STREAM_ALARM, maxVol, 0)

            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            val ringtone = RingtoneManager.getRingtone(applicationContext, uri)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                ringtone.isLooping = true
            }
            ringtone.audioAttributes = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            ringtone.play()
            activeRingtone = ringtone

            val stopper = Runnable { stopAlarm() }
            stopAlarmRunnable = stopper
            mainHandler.postDelayed(stopper, durationSec * 1000L)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun stopAlarm() {
        stopAlarmRunnable?.let { mainHandler.removeCallbacks(it) }
        stopAlarmRunnable = null
        try {
            activeRingtone?.stop()
        } catch (_: Exception) {
        }
        activeRingtone = null
    }

    private fun lockPhoneNow(): Boolean {
        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val adminComp = ComponentName(this, MintuDeviceAdminReceiver::class.java)
        return if (dpm.isAdminActive(adminComp)) {
            dpm.lockNow()
            true
        } else {
            false
        }
    }

    private fun requestDeviceAdmin() {
        val adminComp = ComponentName(this, MintuDeviceAdminReceiver::class.java)
        val intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
            putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, adminComp)
            putExtra(
                DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                "Allow Kairo PC to remotely lock your screen if your phone is lost."
            )
        }
        startActivity(intent)
    }

    private fun openNotificationSettings() {
        startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
    }

    private fun saveBytesToDownloads(rawName: String, bytes: ByteArray): String {
        val safeName = rawName.replace(Regex("[<>:\"/\\\\|?*\\x00-\\x1f]"), "_").ifBlank { "kairo-file.bin" }
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream")
                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Kairo")
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("MediaStore insert failed")
            contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                ?: throw IllegalStateException("Cannot open output stream")
            "Downloads/Kairo/$safeName"
        } else {
            val dir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "Kairo"
            )
            dir.mkdirs()
            val out = File(dir, safeName)
            FileOutputStream(out).use { it.write(bytes) }
            out.absolutePath
        }
    }
}
