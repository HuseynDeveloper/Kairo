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
import android.graphics.ImageFormat
import android.graphics.PixelFormat
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.ImageReader
import android.media.MediaRecorder
import android.media.Ringtone
import android.media.RingtoneManager
import java.security.MessageDigest
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.StatFs
import android.provider.ContactsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.provider.Telephony
import android.telephony.SmsManager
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
    private val reqScreenMirror = 4813
    private var methodChannel: MethodChannel? = null
    private var activeRingtone: Ringtone? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var stopAlarmRunnable: Runnable? = null
    private var pendingCaptureUri: Uri? = null
    private var pendingOcrUri: Uri? = null
    private var torchEnabled: Boolean = false
    private var pendingSharePayload: Map<String, Any>? = null
    private var pendingQuickAction: String? = null

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var mirrorThread: HandlerThread? = null
    private var lastFrameSentMs: Long = 0L

    private var webcamDevice: CameraDevice? = null
    private var webcamSession: CameraCaptureSession? = null
    private var webcamReader: ImageReader? = null
    private var webcamThread: HandlerThread? = null
    private var lastCamSentMs: Long = 0L
    private val reqSmsPerm = 4814
    private val reqAudioPerm = 4815

    @Volatile private var micStreaming = false
    private var micRecord: AudioRecord? = null
    private var micThread: Thread? = null
    private var pcAudioTrack: AudioTrack? = null

    private val allowedFolders = setOf("Download", "DCIM", "Documents", "Pictures")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        handleIncomingShareIntent(intent)
        handleQuickActionIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingShareIntent(intent)
        handleQuickActionIntent(intent)
    }

    private fun handleQuickActionIntent(intent: Intent?) {
        val act = intent?.getStringExtra("kairo_quick_action") ?: return
        if (act.isBlank()) return
        pendingQuickAction = act
        mainHandler.post { methodChannel?.invokeMethod("onQuickTileAction", mapOf("action" to act)) }
    }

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
                "savePrefs" -> {
                    val json = call.argument<String>("json") ?: "{}"
                    try {
                        File(filesDir, "kairo_prefs.json").writeText(json, Charsets.UTF_8)
                        result.success(true)
                    } catch (_: Exception) {
                        result.success(false)
                    }
                }
                "loadPrefs" -> {
                    val f = File(filesDir, "kairo_prefs.json")
                    result.success(if (f.exists()) f.readText(Charsets.UTF_8) else "")
                }
                "takePendingShare" -> {
                    val p = pendingSharePayload
                    pendingSharePayload = null
                    result.success(p)
                }
                "takePendingQuickAction" -> {
                    val a = pendingQuickAction
                    pendingQuickAction = null
                    result.success(a)
                }
                "setForegroundService" -> {
                    val enabled = call.argument<Boolean>("enabled") ?: false
                    val title = call.argument<String>("title") ?: "Kairo"
                    val text = call.argument<String>("text") ?: "Connected"
                    result.success(toggleForegroundService(enabled, title, text, false))
                }
                "startScreenMirror" -> {
                    result.success(requestScreenMirror())
                }
                "stopScreenMirror" -> {
                    stopScreenMirrorInternal()
                    result.success(true)
                }
                "toggleTorch" -> {
                    result.success(toggleFlashlight())
                }
                "setRingerMode" -> {
                    val mode = call.argument<String>("mode") ?: "normal"
                    result.success(applyRingerMode(mode))
                }
                "setMediaVolume" -> {
                    val pct = (call.argument<Int>("volume") ?: 50).coerceIn(0, 100)
                    result.success(applyMediaVolume(pct))
                }
                "dialNumber" -> {
                    val num = call.argument<String>("number") ?: ""
                    result.success(openDialer(num))
                }
                "getPhoneTelemetry" -> {
                    result.success(readPhoneTelemetry())
                }
                "isRemoteControlActive" -> {
                    result.success(KairoRemoteInputBus.isActive())
                }
                "openAccessibilitySettings" -> {
                    startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                    result.success(true)
                }
                "dispatchPhoneInput" -> {
                    val act = call.argument<String>("action") ?: ""
                    val ok = when (act) {
                        "tap" -> KairoRemoteInputBus.tapNormalized(
                            (call.argument<Number>("x") ?: 0.5).toDouble(),
                            (call.argument<Number>("y") ?: 0.5).toDouble()
                        )
                        "swipe" -> KairoRemoteInputBus.swipeNormalized(
                            (call.argument<Number>("x1") ?: 0.5).toDouble(),
                            (call.argument<Number>("y1") ?: 0.5).toDouble(),
                            (call.argument<Number>("x2") ?: 0.5).toDouble(),
                            (call.argument<Number>("y2") ?: 0.5).toDouble()
                        )
                        "back" -> KairoRemoteInputBus.globalBack()
                        "home" -> KairoRemoteInputBus.globalHome()
                        "recents" -> KairoRemoteInputBus.globalRecents()
                        "type" -> KairoRemoteInputBus.typeText(call.argument<String>("text") ?: "")
                        else -> false
                    }
                    result.success(ok)
                }
                "startPhoneWebcam" -> {
                    val facing = call.argument<String>("facing") ?: "back"
                    result.success(startWebcamStream(facing))
                }
                "stopPhoneWebcam" -> {
                    stopWebcamStream()
                    result.success(true)
                }
                "hasSmsPermission" -> {
                    result.success(hasSmsPerms())
                }
                "requestSmsPermission" -> {
                    requestPermissions(
                        arrayOf(Manifest.permission.READ_SMS, Manifest.permission.SEND_SMS, Manifest.permission.READ_CONTACTS),
                        reqSmsPerm
                    )
                    result.success(true)
                }
                "listSmsThreads" -> {
                    val limit = (call.argument<Int>("limit") ?: 30).coerceIn(1, 50)
                    Thread {
                        val list = querySmsThreads(limit)
                        mainHandler.post { result.success(list) }
                    }.start()
                }
                "sendSms" -> {
                    val addr = call.argument<String>("address") ?: ""
                    val body = call.argument<String>("body") ?: ""
                    result.success(sendSmsMessage(addr, body))
                }
                "startPhoneMic" -> {
                    result.success(startPhoneMicStream())
                }
                "stopPhoneMic" -> {
                    stopPhoneMicStream()
                    result.success(true)
                }
                "startPcAudioPlayer" -> {
                    result.success(startPcAudioPlayer())
                }
                "feedPcAudioChunk" -> {
                    val b64 = call.argument<String>("pcm_b64") ?: ""
                    feedPcAudioChunk(b64)
                    result.success(true)
                }
                "stopPcAudioPlayer" -> {
                    stopPcAudioPlayer()
                    result.success(true)
                }
                "createSafeFolder" -> {
                    val dir = call.argument<String>("dir") ?: "Download"
                    val name = call.argument<String>("name") ?: ""
                    result.success(createSafeFolder(dir, name))
                }
                "renameSafeEntry" -> {
                    val path = call.argument<String>("path") ?: ""
                    val newName = call.argument<String>("newName") ?: ""
                    result.success(renameSafeEntry(path, newName))
                }
                "writeSafeFile" -> {
                    val dir = call.argument<String>("dir") ?: "Download"
                    val name = call.argument<String>("name") ?: ""
                    val bytes = call.argument<ByteArray>("bytes")
                    if (bytes == null) {
                        result.success(false)
                    } else {
                        Thread {
                            val ok = writeSafeFile(dir, name, bytes)
                            mainHandler.post { result.success(ok) }
                        }.start()
                    }
                }
                "listSyncFolder" -> {
                    Thread {
                        val items = listSyncFolderEntries()
                        mainHandler.post { result.success(items) }
                    }.start()
                }
                "readSyncFile" -> {
                    val name = call.argument<String>("name") ?: ""
                    Thread {
                        val bytes = readSyncFileBytes(name)
                        mainHandler.post { result.success(bytes) }
                    }.start()
                }
                "writeSyncFile" -> {
                    val name = call.argument<String>("name") ?: ""
                    val bytes = call.argument<ByteArray>("bytes")
                    if (bytes == null) {
                        result.success(false)
                    } else {
                        Thread {
                            val ok = writeSyncFileBytes(name, bytes)
                            mainHandler.post { result.success(ok) }
                        }.start()
                    }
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
        } else if (requestCode == reqScreenMirror && resultCode == Activity.RESULT_OK && data != null) {
            beginMediaProjection(resultCode, data)
        }
    }

    override fun onDestroy() {
        MintuNotificationBus.listener = null
        MintuNotificationBus.callListener = null
        stopAlarm()
        stopScreenMirrorInternal()
        stopWebcamStream()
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

    private fun resolvePublicRoot(rootName: String): File {
        return Environment.getExternalStoragePublicDirectory(
            when (rootName) {
                "DCIM" -> Environment.DIRECTORY_DCIM
                "Documents" -> Environment.DIRECTORY_DOCUMENTS
                "Pictures" -> Environment.DIRECTORY_PICTURES
                else -> Environment.DIRECTORY_DOWNLOADS
            }
        )
    }

    private fun normalizeSafeRelPath(rawPath: String): Pair<String, List<String>> {
        val cleaned = rawPath.replace("\\", "/").trim().trim('/')
        if (cleaned.isEmpty()) return Pair("Download", emptyList())
        val rawParts = cleaned.split("/").filter { it.isNotBlank() }
        if (rawParts.isEmpty() || !allowedFolders.contains(rawParts[0])) {
            return Pair("Download", emptyList())
        }
        val sub = mutableListOf<String>()
        for (seg in rawParts.drop(1)) {
            if (seg == "." || seg == ".." || seg.contains('\u0000')) {
                return Pair(rawParts[0], emptyList())
            }
            sub.add(seg)
        }
        return Pair(rawParts[0], sub)
    }

    private fun listSafeFolder(rawPath: String): Map<String, Any> {
        val (rootName, subParts) = normalizeSafeRelPath(rawPath)
        val items = mutableListOf<Map<String, Any>>()
        var activeRel = if (subParts.isEmpty()) rootName else "$rootName/${subParts.joinToString("/")}"
        var parentRel = if (subParts.isEmpty()) {
            ""
        } else if (subParts.size == 1) {
            rootName
        } else {
            "$rootName/${subParts.dropLast(1).joinToString("/")}"
        }
        try {
            val base = resolvePublicRoot(rootName)
            var target = base
            for (seg in subParts) target = File(target, seg)
            val baseCanon = base.canonicalPath
            val targetCanon = target.canonicalPath
            if (targetCanon != baseCanon && !targetCanon.startsWith(baseCanon + File.separator)) {
                target = base
                activeRel = rootName
                parentRel = ""
            }
            val rawList = target.listFiles()?.filter { !it.name.startsWith(".") } ?: emptyList()
            val sorted = rawList.sortedWith(
                compareByDescending<File> { it.isDirectory }
                    .thenBy { if (it.isDirectory) it.name.lowercase() else "" }
                    .thenByDescending { it.lastModified() }
            )
            for (f in sorted.take(120)) {
                items.add(
                    mapOf(
                        "name" to f.name,
                        "path" to "$activeRel/${f.name}",
                        "is_dir" to f.isDirectory,
                        "size" to if (f.isFile) f.length() else 0L,
                        "date_ts" to f.lastModified()
                    )
                )
            }
        } catch (_: Exception) {
        }
        return mapOf("dir" to activeRel, "parent" to parentRel, "total" to items.size, "items" to items)
    }

    private fun readSafeFile(relPath: String): ByteArray? {
        val cleaned = relPath.replace("\\", "/").trim().trim('/')
        val parts = cleaned.split("/").filter { it.isNotBlank() }
        if (parts.size < 2 || !allowedFolders.contains(parts[0])) return null
        if (parts.any { it == "." || it == ".." || it.contains('\u0000') }) return null
        val base = resolvePublicRoot(parts[0])
        var target = base
        for (seg in parts.drop(1)) target = File(target, seg)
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

    private fun toggleForegroundService(enabled: Boolean, title: String, text: String, mirror: Boolean): Boolean {
        return try {
            val svc = Intent(this, KairoForegroundService::class.java).apply {
                putExtra(KairoForegroundService.EXTRA_TITLE, title)
                putExtra(KairoForegroundService.EXTRA_TEXT, text)
                putExtra(KairoForegroundService.EXTRA_MIRROR, mirror)
            }
            if (enabled) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(svc)
                } else {
                    startService(svc)
                }
            } else {
                stopService(svc)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun requestScreenMirror(): Boolean {
        return try {
            toggleForegroundService(true, "Kairo Screen Mirror", "Streaming screen over local Wi-Fi", true)
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            startActivityForResult(mpm.createScreenCaptureIntent(), reqScreenMirror)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun beginMediaProjection(resultCode: Int, data: Intent) {
        stopScreenMirrorInternal()
        try {
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            val mp = mpm.getMediaProjection(resultCode, data) ?: return
            mediaProjection = mp
            mp.registerCallback(object : MediaProjection.Callback() {
                override fun onStop() {
                    stopScreenMirrorInternal()
                    mainHandler.post { methodChannel?.invokeMethod("onScreenMirrorStopped", null) }
                }
            }, mainHandler)

            val dm = resources.displayMetrics
            val scale = if (dm.widthPixels > 480) 480f / dm.widthPixels.toFloat() else 1f
            val w = (dm.widthPixels * scale).toInt().coerceAtLeast(240)
            val h = (dm.heightPixels * scale).toInt().coerceAtLeast(320)

            val thread = HandlerThread("KairoMirrorThread").apply { start() }
            mirrorThread = thread
            val handler = Handler(thread.looper)

            val reader = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 2)
            imageReader = reader
            reader.setOnImageAvailableListener({ rdr ->
                val img = rdr.acquireLatestImage() ?: return@setOnImageAvailableListener
                try {
                    val now = System.currentTimeMillis()
                    if (now - lastFrameSentMs < 200L) return@setOnImageAvailableListener
                    lastFrameSentMs = now
                    val plane = img.planes[0]
                    val buffer = plane.buffer
                    val pixelStride = plane.pixelStride
                    val rowStride = plane.rowStride
                    val rowPadding = rowStride - pixelStride * w
                    val bmp = Bitmap.createBitmap(w + rowPadding / pixelStride, h, Bitmap.Config.ARGB_8888)
                    bmp.copyPixelsFromBuffer(buffer)
                    val cropped = if (bmp.width != w) Bitmap.createBitmap(bmp, 0, 0, w, h) else bmp
                    val baos = ByteArrayOutputStream()
                    cropped.compress(Bitmap.CompressFormat.JPEG, 58, baos)
                    if (cropped !== bmp) cropped.recycle()
                    bmp.recycle()
                    val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                    mainHandler.post {
                        methodChannel?.invokeMethod("onScreenFrame", mapOf("jpg_b64" to b64))
                    }
                } catch (_: Exception) {
                } finally {
                    img.close()
                }
            }, handler)

            virtualDisplay = mp.createVirtualDisplay(
                "KairoMirror",
                w,
                h,
                dm.densityDpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                reader.surface,
                null,
                handler
            )
        } catch (_: Exception) {
            stopScreenMirrorInternal()
        }
    }

    private fun stopScreenMirrorInternal() {
        try { virtualDisplay?.release() } catch (_: Exception) {}
        virtualDisplay = null
        try { imageReader?.close() } catch (_: Exception) {}
        imageReader = null
        try { mediaProjection?.stop() } catch (_: Exception) {}
        mediaProjection = null
        try { mirrorThread?.quitSafely() } catch (_: Exception) {}
        mirrorThread = null
    }

    private fun toggleFlashlight(): Boolean {
        return try {
            val cm = getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val camId = cm.cameraIdList.firstOrNull { id ->
                cm.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            } ?: return false
            torchEnabled = !torchEnabled
            cm.setTorchMode(camId, torchEnabled)
            torchEnabled
        } catch (_: Exception) {
            torchEnabled
        }
    }

    private fun applyRingerMode(mode: String): Boolean {
        return try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.ringerMode = when (mode.lowercase()) {
                "silent" -> AudioManager.RINGER_MODE_SILENT
                "vibrate" -> AudioManager.RINGER_MODE_VIBRATE
                else -> AudioManager.RINGER_MODE_NORMAL
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun applyMediaVolume(pct: Int): Boolean {
        return try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            val target = ((pct / 100.0) * max).toInt().coerceIn(0, max)
            am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun openDialer(raw: String): Boolean {
        val clean = raw.replace(Regex("[^0-9+*#-]"), "")
        if (clean.isEmpty()) return false
        return try {
            val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$clean")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun readPhoneTelemetry(): Map<String, Any> {
        var freeGb = 0.0
        var totalGb = 0.0
        try {
            val stat = StatFs(Environment.getDataDirectory().path)
            freeGb = Math.round((stat.availableBytes / (1024.0 * 1024.0 * 1024.0)) * 10.0) / 10.0
            totalGb = Math.round((stat.totalBytes / (1024.0 * 1024.0 * 1024.0)) * 10.0) / 10.0
        } catch (_: Exception) {}

        var ringer = "normal"
        var mediaVol = 50
        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            ringer = when (am.ringerMode) {
                AudioManager.RINGER_MODE_SILENT -> "silent"
                AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
                else -> "normal"
            }
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            mediaVol = ((am.getStreamVolume(AudioManager.STREAM_MUSIC) * 100.0) / max).toInt()
        } catch (_: Exception) {}

        var ssid = ""
        try {
            val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            @Suppress("DEPRECATION")
            val rawSsid = wm.connectionInfo?.ssid ?: ""
            if (rawSsid.isNotBlank() && rawSsid != "<unknown ssid>") {
                ssid = rawSsid.trim('"')
            }
        } catch (_: Exception) {}

        return mapOf(
            "free_gb" to freeGb,
            "total_gb" to totalGb,
            "wifi_ssid" to ssid,
            "torch_on" to torchEnabled,
            "ringer_mode" to ringer,
            "media_vol" to mediaVol
        )
    }

    private fun queryDisplayName(uri: Uri): String {
        try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val name = c.getString(0)
                    if (!name.isNullOrBlank()) return name
                }
            }
        } catch (_: Exception) {}
        return "shared_${System.currentTimeMillis()}.bin"
    }

    private fun handleIncomingShareIntent(intent: Intent?) {
        if (intent == null) return
        val act = intent.action ?: return
        if (act != Intent.ACTION_SEND && act != Intent.ACTION_SEND_MULTIPLE) return

        val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
        if (!sharedText.isNullOrBlank() && act == Intent.ACTION_SEND && intent.type == "text/plain") {
            val payload = mapOf<String, Any>("type" to "text", "text" to sharedText)
            pendingSharePayload = payload
            mainHandler.post { methodChannel?.invokeMethod("onSharedPayload", payload) }
            return
        }

        val uris = mutableListOf<Uri>()
        if (act == Intent.ACTION_SEND) {
            @Suppress("DEPRECATION")
            val u = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
            if (u != null) uris.add(u)
        } else {
            @Suppress("DEPRECATION")
            val list = intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
            if (list != null) uris.addAll(list)
        }
        if (uris.isEmpty()) return

        Thread {
            val filesList = mutableListOf<Map<String, Any>>()
            for (u in uris.take(10)) {
                try {
                    val bytes = contentResolver.openInputStream(u)?.use { it.readBytes() } ?: continue
                    if (bytes.isEmpty() || bytes.size > 40 * 1024 * 1024) continue
                    filesList.add(mapOf("name" to queryDisplayName(u), "bytes" to bytes))
                } catch (_: Exception) {}
            }
            if (filesList.isNotEmpty()) {
                val payload = mapOf<String, Any>("type" to "files", "files" to filesList)
                pendingSharePayload = payload
                mainHandler.post { methodChannel?.invokeMethod("onSharedPayload", payload) }
            }
        }.start()
    }

    private fun startWebcamStream(facing: String): Boolean {
        stopWebcamStream()
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), reqPhotosPerm)
            return false
        }
        return try {
            val cm = getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val wantFront = facing.equals("front", ignoreCase = true)
            val targetFacing = if (wantFront) CameraCharacteristics.LENS_FACING_FRONT else CameraCharacteristics.LENS_FACING_BACK
            val camId = cm.cameraIdList.firstOrNull { id ->
                cm.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING) == targetFacing
            } ?: cm.cameraIdList.firstOrNull() ?: return false

            val chars = cm.getCameraCharacteristics(camId)
            val sensorOrient = chars.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 0
            val streamMap = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
            val jpegSizes = streamMap?.getOutputSizes(ImageFormat.JPEG) ?: emptyArray()
            val chosenSize = jpegSizes
                .filter { it.width in 240..480 && it.height in 180..480 }
                .maxByOrNull { it.width * it.height }
                ?: jpegSizes.minByOrNull { it.width * it.height }
                ?: Size(320, 240)

            val thread = HandlerThread("KairoWebcamThread").apply { start() }
            webcamThread = thread
            val handler = Handler(thread.looper)

            val reader = ImageReader.newInstance(chosenSize.width, chosenSize.height, ImageFormat.JPEG, 2)
            webcamReader = reader
            reader.setOnImageAvailableListener({ rdr ->
                val img = rdr.acquireLatestImage() ?: return@setOnImageAvailableListener
                try {
                    val now = System.currentTimeMillis()
                    if (now - lastCamSentMs < 55L) return@setOnImageAvailableListener
                    lastCamSentMs = now
                    val buf = img.planes[0].buffer
                    val bytes = ByteArray(buf.remaining())
                    buf.get(bytes)
                    val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                    mainHandler.post { methodChannel?.invokeMethod("onCamFrame", mapOf("jpg_b64" to b64)) }
                } catch (_: Exception) {
                } finally {
                    img.close()
                }
            }, handler)

            cm.openCamera(camId, object : CameraDevice.StateCallback() {
                override fun onOpened(camera: CameraDevice) {
                    webcamDevice = camera
                    try {
                        val req = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                            addTarget(reader.surface)
                            set(CaptureRequest.JPEG_QUALITY, 45.toByte())
                            set(CaptureRequest.JPEG_ORIENTATION, sensorOrient)
                        }
                        @Suppress("DEPRECATION")
                        camera.createCaptureSession(listOf(reader.surface), object : CameraCaptureSession.StateCallback() {
                            override fun onConfigured(session: CameraCaptureSession) {
                                webcamSession = session
                                try {
                                    session.setRepeatingRequest(req.build(), null, handler)
                                } catch (_: Exception) {}
                            }
                            override fun onConfigureFailed(session: CameraCaptureSession) {
                                stopWebcamStream()
                            }
                        }, handler)
                    } catch (_: Exception) {
                        stopWebcamStream()
                    }
                }
                override fun onDisconnected(camera: CameraDevice) { stopWebcamStream() }
                override fun onError(camera: CameraDevice, error: Int) { stopWebcamStream() }
            }, handler)
            true
        } catch (_: Exception) {
            stopWebcamStream()
            false
        }
    }

    private fun stopWebcamStream() {
        try { webcamSession?.close() } catch (_: Exception) {}
        webcamSession = null
        try { webcamDevice?.close() } catch (_: Exception) {}
        webcamDevice = null
        try { webcamReader?.close() } catch (_: Exception) {}
        webcamReader = null
        try { webcamThread?.quitSafely() } catch (_: Exception) {}
        webcamThread = null
    }

    private fun hasSmsPerms(): Boolean {
        return checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED &&
            checkSelfPermission(Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED
    }

    private fun resolveContactName(address: String): String {
        if (checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) return address
        return try {
            val uri = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(address))
            contentResolver.query(uri, arrayOf(ContactsContract.PhoneLookup.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) ?: address else address
            } ?: address
        } catch (_: Exception) {
            address
        }
    }

    private fun querySmsThreads(limit: Int): List<Map<String, Any>> {
        if (!hasSmsPerms()) return emptyList()
        val rows = mutableListOf<Map<String, Any>>()
        try {
            val cursor = contentResolver.query(
                Telephony.Sms.CONTENT_URI,
                arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.TYPE),
                null,
                null,
                "${Telephony.Sms.DATE} DESC"
            )
            cursor?.use { c ->
                val idxAddr = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
                val idxBody = c.getColumnIndexOrThrow(Telephony.Sms.BODY)
                val idxDate = c.getColumnIndexOrThrow(Telephony.Sms.DATE)
                val idxType = c.getColumnIndexOrThrow(Telephony.Sms.TYPE)
                while (c.moveToNext() && rows.size < limit) {
                    val addr = c.getString(idxAddr) ?: continue
                    val body = c.getString(idxBody) ?: ""
                    val date = c.getLong(idxDate)
                    val isIn = c.getInt(idxType) == Telephony.Sms.MESSAGE_TYPE_INBOX
                    rows.add(mapOf(
                        "address" to addr,
                        "name" to resolveContactName(addr),
                        "body" to body,
                        "date_ts" to date,
                        "is_incoming" to isIn
                    ))
                }
            }
        } catch (_: Exception) {}
        return rows
    }

    private fun sendSmsMessage(address: String, body: String): Map<String, Any> {
        if (!hasSmsPerms()) return mapOf("ok" to false, "error" to "SMS permission not granted on phone")
        val cleanAddr = address.trim().replace(Regex("[^0-9+*#]"), "")
        val cleanBody = body.trim()
        if (cleanAddr.isEmpty() || cleanBody.isEmpty()) {
            return mapOf("ok" to false, "error" to "Phone number or message is empty")
        }
        return try {
            val baseMgr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                getSystemService(SmsManager::class.java)
            } else {
                @Suppress("DEPRECATION")
                SmsManager.getDefault()
            }
            val subId = SmsManager.getDefaultSmsSubscriptionId()
            val mgr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && subId >= 0) {
                try {
                    baseMgr.createForSubscriptionId(subId)
                } catch (_: Exception) {
                    baseMgr
                }
            } else {
                baseMgr
            }
            val parts = mgr.divideMessage(cleanBody)
            if (parts != null && parts.size > 1) {
                mgr.sendMultipartTextMessage(cleanAddr, null, parts, null, null)
            } else {
                mgr.sendTextMessage(cleanAddr, null, cleanBody, null, null)
            }
            mapOf("ok" to true, "error" to "")
        } catch (e: Exception) {
            mapOf("ok" to false, "error" to (e.message ?: "SMS send failed"))
        }
    }

    private fun startPhoneMicStream(): Boolean {
        stopPhoneMicStream()
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), reqAudioPerm)
            return false
        }
        return try {
            val sampleRate = 16000
            val minBuf = AudioRecord.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            ).coerceAtLeast(3200)
            val rec = AudioRecord(
                MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                minBuf * 2
            )
            if (rec.state != AudioRecord.STATE_INITIALIZED) {
                rec.release()
                return false
            }
            micRecord = rec
            micStreaming = true
            rec.startRecording()
            micThread = Thread {
                val buf = ByteArray(3200) // ~100ms at 16kHz 16-bit mono
                while (micStreaming) {
                    val n = try {
                        rec.read(buf, 0, buf.size)
                    } catch (_: Exception) {
                        -1
                    }
                    if (n <= 0) break
                    var sumSq = 0.0
                    var i = 0
                    while (i + 1 < n) {
                        val s = ((buf[i + 1].toInt() shl 8) or (buf[i].toInt() and 0xFF)).toShort().toDouble() / 32768.0
                        sumSq += s * s
                        i += 2
                    }
                    val rms = Math.sqrt(sumSq / (n / 2).coerceAtLeast(1)).coerceIn(0.0, 1.0)
                    val slice = if (n == buf.size) buf else buf.copyOf(n)
                    val b64 = Base64.encodeToString(slice, Base64.NO_WRAP)
                    mainHandler.post {
                        methodChannel?.invokeMethod("onMicChunk", mapOf("pcm_b64" to b64, "rms" to rms))
                    }
                }
            }.apply { start() }
            true
        } catch (_: Exception) {
            stopPhoneMicStream()
            false
        }
    }

    private fun stopPhoneMicStream() {
        micStreaming = false
        try { micRecord?.stop() } catch (_: Exception) {}
        try { micRecord?.release() } catch (_: Exception) {}
        micRecord = null
        micThread = null
    }

    private fun startPcAudioPlayer(): Boolean {
        stopPcAudioPlayer()
        return try {
            val sampleRate = 16000
            val minBuf = AudioTrack.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_OUT_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            ).coerceAtLeast(6400)
            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(minBuf * 2)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build()
            track.play()
            pcAudioTrack = track
            true
        } catch (_: Exception) {
            stopPcAudioPlayer()
            false
        }
    }

    private fun feedPcAudioChunk(b64: String) {
        val track = pcAudioTrack ?: return
        if (b64.isEmpty()) return
        try {
            val pcm = Base64.decode(b64, Base64.DEFAULT)
            if (pcm.isNotEmpty()) {
                track.write(pcm, 0, pcm.size)
            }
        } catch (_: Exception) {}
    }

    private fun stopPcAudioPlayer() {
        try { pcAudioTrack?.pause() } catch (_: Exception) {}
        try { pcAudioTrack?.flush() } catch (_: Exception) {}
        try { pcAudioTrack?.stop() } catch (_: Exception) {}
        try { pcAudioTrack?.release() } catch (_: Exception) {}
        pcAudioTrack = null
    }

    private fun resolveSafeDirectory(rawDir: String): File? {
        val (rootName, subParts) = normalizeSafeRelPath(rawDir)
        val base = resolvePublicRoot(rootName)
        var target = base
        for (seg in subParts) target = File(target, seg)
        val baseCanon = base.canonicalPath
        val targetCanon = target.canonicalPath
        if (targetCanon != baseCanon && !targetCanon.startsWith(baseCanon + File.separator)) return null
        return target
    }

    private fun sanitizeSingleSegment(raw: String): String {
        val clean = raw.replace(Regex("[<>:\"/\\\\|?*\\x00-\\x1f]"), "_").trim()
        if (clean.isEmpty() || clean == "." || clean == "..") return ""
        return clean.take(120)
    }

    private fun createSafeFolder(dirRelPath: String, rawFolderName: String): Boolean {
        val safeName = sanitizeSingleSegment(rawFolderName)
        if (safeName.isEmpty()) return false
        return try {
            val parent = resolveSafeDirectory(dirRelPath) ?: return false
            val target = File(parent, safeName)
            if (!target.canonicalPath.startsWith(parent.canonicalPath + File.separator)) return false
            target.mkdirs() || target.isDirectory
        } catch (_: Exception) {
            false
        }
    }

    private fun renameSafeEntry(relPath: String, rawNewName: String): Boolean {
        val safeNew = sanitizeSingleSegment(rawNewName)
        if (safeNew.isEmpty()) return false
        val cleaned = relPath.replace("\\", "/").trim().trim('/')
        val parts = cleaned.split("/").filter { it.isNotBlank() }
        if (parts.size < 2 || !allowedFolders.contains(parts[0])) return false
        if (parts.any { it == "." || it == ".." || it.contains('\u0000') }) return false
        return try {
            val base = resolvePublicRoot(parts[0])
            var src = base
            for (seg in parts.drop(1)) src = File(src, seg)
            if (!src.canonicalPath.startsWith(base.canonicalPath + File.separator)) return false
            val parent = src.parentFile ?: return false
            val dst = File(parent, safeNew)
            if (!dst.canonicalPath.startsWith(base.canonicalPath + File.separator)) return false
            if (dst.exists()) return false
            src.renameTo(dst)
        } catch (_: Exception) {
            false
        }
    }

    private fun writeSafeFile(dirRelPath: String, rawFileName: String, bytes: ByteArray): Boolean {
        val safeName = sanitizeSingleSegment(rawFileName)
        if (safeName.isEmpty() || bytes.size > 50 * 1024 * 1024) return false
        return try {
            val dir = resolveSafeDirectory(dirRelPath) ?: return false
            if (!dir.exists()) dir.mkdirs()
            val out = File(dir, safeName)
            if (!out.canonicalPath.startsWith(dir.canonicalPath + File.separator)) return false
            try {
                FileOutputStream(out).use { it.write(bytes) }
                true
            } catch (_: Exception) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream")
                        put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Kairo")
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return false
                    true
                } else {
                    false
                }
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun getSyncDirectory(): File {
        val dl = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
        val dir = File(File(dl, "Kairo"), "Sync")
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    private fun sha256Hex(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(16384)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                md.update(buf, 0, n)
            }
        }
        return bytesToHex(md.digest())
    }

    private fun listSyncFolderEntries(): List<Map<String, Any>> {
        val out = mutableListOf<Map<String, Any>>()
        try {
            val dir = getSyncDirectory()
            val files = dir.listFiles()?.filter { it.isFile && !it.name.startsWith(".") && it.length() <= 20 * 1024 * 1024 }
                ?.sortedByDescending { it.lastModified() } ?: emptyList()
            for (f in files.take(80)) {
                out.add(
                    mapOf(
                        "name" to f.name,
                        "size" to f.length(),
                        "mtime" to f.lastModified(),
                        "sha256" to sha256Hex(f)
                    )
                )
            }
        } catch (_: Exception) {}
        return out
    }

    private fun readSyncFileBytes(rawName: String): ByteArray? {
        val safe = sanitizeSingleSegment(rawName)
        if (safe.isEmpty()) return null
        return try {
            val dir = getSyncDirectory()
            val f = File(dir, safe)
            if (!f.canonicalPath.startsWith(dir.canonicalPath + File.separator)) return null
            if (!f.isFile || f.length() > 20 * 1024 * 1024) return null
            f.readBytes()
        } catch (_: Exception) {
            null
        }
    }

    private fun writeSyncFileBytes(rawName: String, bytes: ByteArray): Boolean {
        val safe = sanitizeSingleSegment(rawName)
        if (safe.isEmpty() || bytes.size > 20 * 1024 * 1024) return false
        return try {
            val dir = getSyncDirectory()
            val f = File(dir, safe)
            if (!f.canonicalPath.startsWith(dir.canonicalPath + File.separator)) return false
            try {
                FileOutputStream(f).use { it.write(bytes) }
                true
            } catch (_: Exception) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safe)
                        put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream")
                        put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Kairo/Sync")
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return false
                    true
                } else {
                    false
                }
            }
        } catch (_: Exception) {
            false
        }
    }
}
