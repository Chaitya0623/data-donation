package com.anonymous.arbiterdatadonation

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import android.view.WindowManager
import java.io.File
import java.io.FileOutputStream
import java.util.Locale

class ScreenCaptureService : Service() {
  private var projection: MediaProjection? = null
  private var virtualDisplay: VirtualDisplay? = null
  private var imageReader: ImageReader? = null
  private var workerThread: HandlerThread? = null
  private var workerHandler: Handler? = null
  private var lastFrameAt = 0L
  private var stopping = false

  private val projectionCallback = object : MediaProjection.Callback() {
    override fun onStop() {
      finishCapture(stopProjection = false)
    }

    override fun onCapturedContentResize(width: Int, height: Int) {
      resizeCapture(width, height)
    }
  }

  override fun onCreate() {
    super.onCreate()
    runningService = this
    createNotificationChannel()
    workerThread = HandlerThread("donation-screen-capture").also { it.start() }
    workerHandler = Handler(workerThread!!.looper)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> finishCapture(stopProjection = true)
      ACTION_START -> beginCapture(intent)
      else -> stopSelf(startId)
    }
    return START_NOT_STICKY
  }

  private fun beginCapture(intent: Intent) {
    if (projection != null) return

    val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, -1)
    val resultData = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(EXTRA_RESULT_DATA)
    }

    if (resultCode < 0 || resultData == null) {
      recordError("Android did not return screen-capture permission data.")
      finishCapture(stopProjection = false)
      return
    }

    try {
      startAsForegroundService()
      val manager = getSystemService(MediaProjectionManager::class.java)
      val mediaProjection = requireNotNull(manager.getMediaProjection(resultCode, resultData)) {
        "Android did not create a media projection."
      }
      projection = mediaProjection
      mediaProjection.registerCallback(projectionCallback, workerHandler)

      val metrics = resources.displayMetrics
      val width = metrics.widthPixels
      val height = metrics.heightPixels
      val density = metrics.densityDpi
      imageReader = createImageReader(width, height)
      virtualDisplay = mediaProjection.createVirtualDisplay(
        "ArbiterDonationCapture",
        width,
        height,
        density,
        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
        imageReader?.surface,
        null,
        workerHandler,
      )

      preferences().edit()
        .putBoolean(KEY_ACTIVE, true)
        .remove(KEY_ERROR)
        .apply()
    } catch (error: Exception) {
      Log.e(TAG, "Could not start the screen-capture session.", error)
      recordError(error.message ?: "Could not start screen capture.")
      finishCapture(stopProjection = true)
    }
  }

  private fun startAsForegroundService() {
    val notification = buildNotification()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION,
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun createImageReader(width: Int, height: Int): ImageReader =
    ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2).also { reader ->
      reader.setOnImageAvailableListener({ availableReader ->
        captureFrame(availableReader)
      }, workerHandler)
    }

  private fun captureFrame(reader: ImageReader) {
    val image = reader.acquireLatestImage() ?: return
    try {
      val now = SystemClock.elapsedRealtime()
      if (now - lastFrameAt < FRAME_INTERVAL_MS) return
      lastFrameAt = now

      val currentCount = preferences().getInt(KEY_FRAME_COUNT, 0)
      if (currentCount >= MAX_FRAMES) {
        finishCapture(stopProjection = true)
        return
      }

      val path = saveFrame(image, currentCount + 1)
      preferences().edit()
        .putInt(KEY_FRAME_COUNT, currentCount + 1)
        .putString(KEY_LATEST_FRAME, path)
        .apply()

      if (currentCount + 1 >= MAX_FRAMES) {
        finishCapture(stopProjection = true)
      }
    } catch (error: Exception) {
      Log.e(TAG, "Could not save a screen-capture frame.", error)
      recordError(error.message ?: "Could not save a capture frame.")
      finishCapture(stopProjection = true)
    } finally {
      image.close()
    }
  }

  private fun saveFrame(image: Image, frameNumber: Int): String {
    val plane = image.planes.first()
    val pixelStride = plane.pixelStride
    val paddedWidth = image.width + (plane.rowStride - pixelStride * image.width) / pixelStride
    val bitmap = Bitmap.createBitmap(paddedWidth, image.height, Bitmap.Config.ARGB_8888)
    bitmap.copyPixelsFromBuffer(plane.buffer)

    val cropped = Bitmap.createBitmap(bitmap, 0, 0, image.width, image.height)
    val output = if (cropped.width > MAX_FRAME_WIDTH) {
      val outputHeight = (cropped.height * MAX_FRAME_WIDTH.toFloat() / cropped.width).toInt()
      Bitmap.createScaledBitmap(cropped, MAX_FRAME_WIDTH, outputHeight, true)
    } else {
      cropped
    }

    val directory = File(cacheDir, FRAME_DIRECTORY)
    if (!directory.exists() && !directory.mkdirs()) {
      throw IllegalStateException("Could not create the local capture directory.")
    }
    val file = File(directory, String.format(Locale.US, "frame_%03d.jpg", frameNumber))
    FileOutputStream(file).use { outputStream ->
      if (!output.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, outputStream)) {
        throw IllegalStateException("Could not encode the captured frame.")
      }
    }

    if (output !== cropped) output.recycle()
    if (cropped !== bitmap) cropped.recycle()
    bitmap.recycle()
    return file.absolutePath
  }

  private fun resizeCapture(width: Int, height: Int) {
    if (width <= 0 || height <= 0 || stopping) return
    val replacementReader = createImageReader(width, height)
    virtualDisplay?.resize(width, height, resources.displayMetrics.densityDpi)
    virtualDisplay?.surface = replacementReader.surface
    imageReader?.close()
    imageReader = replacementReader
  }

  private fun finishCapture(stopProjection: Boolean) {
    if (stopping) return
    stopping = true

    imageReader?.setOnImageAvailableListener(null, null)
    virtualDisplay?.release()
    virtualDisplay = null
    imageReader?.close()
    imageReader = null

    val activeProjection = projection
    projection = null
    if (activeProjection != null) {
      activeProjection.unregisterCallback(projectionCallback)
      if (stopProjection) activeProjection.stop()
    }

    preferences().edit().putBoolean(KEY_ACTIVE, false).apply()
    workerThread?.quitSafely()
    workerThread = null
    workerHandler = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun buildNotification(): Notification {
    val stopIntent = Intent(this, ScreenCaptureService::class.java).apply {
      action = ACTION_STOP
    }
    val stopPendingIntent = PendingIntent.getService(
      this,
      NOTIFICATION_ID,
      stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      Notification.Builder(this)
    }
    return builder
      .setSmallIcon(android.R.drawable.ic_menu_camera)
      .setContentTitle("Arbiter capture is active")
      .setContentText("Frames stay on this device. Tap Stop to end the session.")
      .setOngoing(true)
      .addAction(android.R.drawable.ic_media_pause, "Stop", stopPendingIntent)
      .build()
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Screen capture",
      NotificationManager.IMPORTANCE_LOW,
    )
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }

  private fun recordError(message: String) {
    preferences().edit()
      .putBoolean(KEY_ACTIVE, false)
      .putString(KEY_ERROR, message)
      .apply()
  }

  private fun preferences() =
    getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)

  override fun onDestroy() {
    if (!stopping) finishCapture(stopProjection = true)
    if (runningService === this) runningService = null
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object {
    const val ACTION_START = "com.anonymous.arbiterdatadonation.CAPTURE_START"
    const val ACTION_STOP = "com.anonymous.arbiterdatadonation.CAPTURE_STOP"
    const val EXTRA_RESULT_CODE = "captureResultCode"
    const val EXTRA_RESULT_DATA = "captureResultData"
    const val PREFERENCES_NAME = "screen_capture"
    const val KEY_ACTIVE = "active"
    const val KEY_FRAME_COUNT = "frameCount"
    const val KEY_LATEST_FRAME = "latestFrame"
    const val KEY_ERROR = "error"
    const val FRAME_DIRECTORY = "screen_capture_frames"

    private const val CHANNEL_ID = "screen_capture"
    private const val NOTIFICATION_ID = 7401
    private const val FRAME_INTERVAL_MS = 2_000L
    private const val MAX_FRAMES = 30
    private const val MAX_FRAME_WIDTH = 1_000
    private const val JPEG_QUALITY = 60
    private const val TAG = "ScreenCaptureService"

    @Volatile
    private var runningService: ScreenCaptureService? = null

    fun isActive(context: Context): Boolean =
      context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
        .getBoolean(KEY_ACTIVE, false)

    fun stop(context: Context) {
      val service = runningService
      if (service != null) {
        service.finishCapture(stopProjection = true)
      } else {
        context.stopService(Intent(context, ScreenCaptureService::class.java))
      }
    }
  }
}
