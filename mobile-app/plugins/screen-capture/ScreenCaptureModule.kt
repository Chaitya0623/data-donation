package com.anonymous.arbiterdatadonation

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Arguments
import java.io.File

class ScreenCaptureModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext), ActivityEventListener {
  private var pendingStartPromise: Promise? = null

  init {
    reactContext.addActivityEventListener(this)
  }

  override fun getName() = "ScreenCapture"

  @ReactMethod
  fun startCapture(promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      promise.reject("E_UNSUPPORTED_ANDROID_VERSION", "App-window capture requires Android 14 or newer.")
      return
    }

    if (ScreenCaptureService.isActive(reactContext)) {
      promise.resolve(true)
      return
    }

    if (pendingStartPromise != null) {
      promise.reject("E_CAPTURE_PENDING", "A screen-capture permission request is already open.")
      return
    }

    val activity = reactContext.currentActivity
    if (activity == null) {
      promise.reject("E_NO_ACTIVITY", "The app must be active before screen capture can start.")
      return
    }

    val manager = activity.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
    pendingStartPromise = promise
    activity.startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_CODE)
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST_CODE) return

    val promise = pendingStartPromise ?: return
    pendingStartPromise = null

    if (resultCode != Activity.RESULT_OK || data == null) {
      promise.resolve(false)
      return
    }

    try {
      val serviceIntent = Intent(reactContext, ScreenCaptureService::class.java).apply {
        action = ScreenCaptureService.ACTION_START
        putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, resultCode)
        putExtra(ScreenCaptureService.EXTRA_RESULT_DATA, data)
      }
      ContextCompat.startForegroundService(reactContext, serviceIntent)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("E_CAPTURE_START", error)
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  @ReactMethod
  fun getCaptureStatus(promise: Promise) {
    val preferences = reactContext.getSharedPreferences(
      ScreenCaptureService.PREFERENCES_NAME,
      Context.MODE_PRIVATE,
    )
    val latestFrame = preferences.getString(ScreenCaptureService.KEY_LATEST_FRAME, null)
    val status = Arguments.createMap().apply {
      putBoolean("active", preferences.getBoolean(ScreenCaptureService.KEY_ACTIVE, false))
      putInt("frameCount", preferences.getInt(ScreenCaptureService.KEY_FRAME_COUNT, 0))
      if (latestFrame == null) {
        putNull("latestFrameUri")
      } else {
        putString("latestFrameUri", "file://$latestFrame")
      }
      val error = preferences.getString(ScreenCaptureService.KEY_ERROR, null)
      if (error == null) {
        putNull("error")
      } else {
        putString("error", error)
      }
    }
    promise.resolve(status)
  }

  @ReactMethod
  fun stopCapture(promise: Promise) {
    ScreenCaptureService.stop(reactContext)
    promise.resolve(null)
  }

  @ReactMethod
  fun clearFrames(promise: Promise) {
    if (ScreenCaptureService.isActive(reactContext)) {
      promise.reject("E_CAPTURE_ACTIVE", "Stop the capture session before deleting its frames.")
      return
    }

    val frameDirectory = File(reactContext.cacheDir, ScreenCaptureService.FRAME_DIRECTORY)
    if (frameDirectory.exists() && !frameDirectory.deleteRecursively()) {
      promise.reject("E_DELETE_FRAMES", "Could not delete the local capture frames.")
      return
    }

    reactContext.getSharedPreferences(
      ScreenCaptureService.PREFERENCES_NAME,
      Context.MODE_PRIVATE,
    ).edit().clear().apply()
    promise.resolve(null)
  }

  companion object {
    private const val REQUEST_CODE = 34181
  }
}
