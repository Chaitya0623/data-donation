package com.anonymous.arbiterdatadonation

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class FeedObserverModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName() = "FeedObserver"

  @ReactMethod
  fun getStatus(promise: Promise) {
    try {
      val stats = SnapshotStore.stats(reactContext)
      val status = Arguments.createMap().apply {
        putBoolean("serviceEnabled", isServiceEnabled())
        putBoolean("serviceConnected", FeedAccessibilityService.connected)
        putBoolean("collecting", SnapshotStore.isCollecting(reactContext))
        putBoolean("batteryUnrestricted", isBatteryUnrestricted())
        putInt("pendingSnapshots", SnapshotStore.pendingSnapshots(reactContext))
        putInt("blockedScreens", stats["blockedScreens"] as Int)
        putInt("droppedBecauseFull", stats["droppedBecauseFull"] as Int)
        putDouble("lastCaptureAt", (stats["lastCaptureAt"] as Long).toDouble())
        val lastApp = stats["lastApp"] as String?
        if (lastApp == null) putNull("lastApp") else putString("lastApp", lastApp)
      }
      promise.resolve(status)
    } catch (error: Exception) {
      promise.reject("E_STATUS", error)
    }
  }

  @ReactMethod
  fun setCollecting(collecting: Boolean, promise: Promise) {
    SnapshotStore.setCollecting(reactContext, collecting)
    promise.resolve(null)
  }

  @ReactMethod
  fun openAccessibilitySettings(promise: Promise) {
    openSettings(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS), promise)
  }

  /** Android 13+ needs "Allow restricted settings" here for sideloaded APKs. */
  @ReactMethod
  fun openAppDetails(promise: Promise) {
    val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
      .setData(Uri.fromParts("package", reactContext.packageName, null))
    openSettings(intent, promise)
  }

  /**
   * Battery optimisation lets phone makers (OnePlus, Samsung, Xiaomi) stop the
   * app in the background, and feed reading with it. Asks Android to exempt
   * the app; falls back to the list of apps if that request is unavailable.
   */
  @ReactMethod
  fun openBatterySettings(promise: Promise) {
    val request = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
      .setData(Uri.fromParts("package", reactContext.packageName, null))
    try {
      request.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext.startActivity(request)
      promise.resolve(null)
    } catch (error: Exception) {
      openSettings(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS), promise)
    }
  }

  private fun isBatteryUnrestricted(): Boolean {
    val power = reactContext.getSystemService(android.content.Context.POWER_SERVICE) as PowerManager
    return power.isIgnoringBatteryOptimizations(reactContext.packageName)
  }

  @ReactMethod
  fun readBatch(promise: Promise) {
    try {
      val batch = SnapshotStore.readOldestBatch(reactContext)
      if (batch == null) {
        promise.resolve(null)
        return
      }
      val lines = Arguments.createArray()
      batch.second.forEach { lines.pushString(it) }
      val result = Arguments.createMap().apply {
        putString("id", batch.first)
        putArray("lines", lines)
      }
      promise.resolve(result)
    } catch (error: Exception) {
      promise.reject("E_READ_BATCH", error)
    }
  }

  @ReactMethod
  fun acknowledgeBatch(id: String, promise: Promise) {
    promise.resolve(SnapshotStore.acknowledge(reactContext, id))
  }

  @ReactMethod
  fun clearSnapshots(promise: Promise) {
    SnapshotStore.clear(reactContext)
    promise.resolve(null)
  }

  private fun isServiceEnabled(): Boolean {
    val enabled = Settings.Secure.getString(
      reactContext.contentResolver,
      Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
    ) ?: return false
    val component = ComponentName(reactContext, FeedAccessibilityService::class.java)
    return enabled.split(':').any { ComponentName.unflattenFromString(it) == component }
  }

  private fun openSettings(intent: Intent, promise: Promise) {
    try {
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext.startActivity(intent)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("E_OPEN_SETTINGS", error)
    }
  }
}
