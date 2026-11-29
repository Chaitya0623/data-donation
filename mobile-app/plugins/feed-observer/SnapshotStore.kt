package com.anonymous.arbiterdatadonation

import android.content.Context
import java.io.File

/**
 * On-device queue of raw screen snapshots, written by FeedAccessibilityService
 * and drained by the JS layer, which parses them into feed sightings and then
 * acknowledges (deletes) each batch. Raw snapshots never leave the device.
 *
 * Layout under filesDir/feed_snapshots:
 *   current.jsonl                    — the batch being written
 *   batch-<millis>-<lines>.jsonl     — closed batches, oldest first
 */
object SnapshotStore {
  private const val DIRECTORY = "feed_snapshots"
  private const val CURRENT = "current.jsonl"
  private const val BATCH_PREFIX = "batch-"
  private const val LINES_PER_BATCH = 50
  private const val MAX_TOTAL_BYTES = 25L * 1024 * 1024

  private const val PREFERENCES = "feed_observer"
  private const val KEY_COLLECTING = "collecting"
  private const val KEY_BLOCKED = "blockedScreens"
  private const val KEY_DROPPED_FULL = "droppedFull"
  private const val KEY_LAST_CAPTURE_AT = "lastCaptureAt"
  private const val KEY_LAST_APP = "lastApp"

  private val batchName = Regex("^batch-(\\d+)-(\\d+)\\.jsonl$")
  private var currentLines: Int? = null

  private fun directory(context: Context): File =
    File(context.filesDir, DIRECTORY).also { if (!it.exists()) it.mkdirs() }

  private fun preferences(context: Context) =
    context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  fun isCollecting(context: Context): Boolean =
    preferences(context).getBoolean(KEY_COLLECTING, false)

  fun setCollecting(context: Context, collecting: Boolean) {
    preferences(context).edit().putBoolean(KEY_COLLECTING, collecting).apply()
  }

  fun countBlocked(context: Context) {
    val preferences = preferences(context)
    preferences.edit().putInt(KEY_BLOCKED, preferences.getInt(KEY_BLOCKED, 0) + 1).apply()
  }

  @Synchronized
  fun append(context: Context, app: String, line: String) {
    val directory = directory(context)
    if (totalBytes(directory) > MAX_TOTAL_BYTES) {
      val preferences = preferences(context)
      preferences.edit().putInt(KEY_DROPPED_FULL, preferences.getInt(KEY_DROPPED_FULL, 0) + 1).apply()
      return
    }
    val current = File(directory, CURRENT)
    val before = currentLineCount(current)
    current.appendText(line + "\n")
    val lines = before + 1
    currentLines = lines
    if (lines >= LINES_PER_BATCH) rotate(directory)
    preferences(context).edit()
      .putLong(KEY_LAST_CAPTURE_AT, System.currentTimeMillis())
      .putString(KEY_LAST_APP, app)
      .apply()
  }

  /** Returns the oldest closed batch (closing the current one if needed), or null. */
  @Synchronized
  fun readOldestBatch(context: Context): Pair<String, List<String>>? {
    val directory = directory(context)
    var batch = oldestBatch(directory)
    if (batch == null) {
      val current = File(directory, CURRENT)
      if (!current.exists() || current.length() == 0L) return null
      rotate(directory)
      batch = oldestBatch(directory) ?: return null
    }
    return batch.name to batch.readLines().filter { it.isNotBlank() }
  }

  @Synchronized
  fun acknowledge(context: Context, name: String): Boolean {
    if (!batchName.matches(name)) return false
    return File(directory(context), name).delete()
  }

  @Synchronized
  fun clear(context: Context) {
    directory(context).deleteRecursively()
    currentLines = 0
    preferences(context).edit()
      .remove(KEY_BLOCKED)
      .remove(KEY_DROPPED_FULL)
      .remove(KEY_LAST_CAPTURE_AT)
      .remove(KEY_LAST_APP)
      .apply()
  }

  @Synchronized
  fun pendingSnapshots(context: Context): Int {
    val directory = directory(context)
    val closed = directory.listFiles().orEmpty().sumOf { file ->
      batchName.matchEntire(file.name)?.groupValues?.get(2)?.toIntOrNull() ?: 0
    }
    return closed + currentLineCount(File(directory, CURRENT))
  }

  fun stats(context: Context): Map<String, Any?> {
    val preferences = preferences(context)
    return mapOf(
      "blockedScreens" to preferences.getInt(KEY_BLOCKED, 0),
      "droppedBecauseFull" to preferences.getInt(KEY_DROPPED_FULL, 0),
      "lastCaptureAt" to preferences.getLong(KEY_LAST_CAPTURE_AT, 0L),
      "lastApp" to preferences.getString(KEY_LAST_APP, null),
    )
  }

  private fun currentLineCount(current: File): Int {
    currentLines?.let { return it }
    val counted = if (current.exists()) current.readLines().count { it.isNotBlank() } else 0
    currentLines = counted
    return counted
  }

  private fun rotate(directory: File) {
    val current = File(directory, CURRENT)
    if (!current.exists()) return
    val lines = current.readLines().count { it.isNotBlank() }
    if (lines == 0) {
      current.delete()
    } else {
      var stamp = System.currentTimeMillis()
      var target = File(directory, "$BATCH_PREFIX$stamp-$lines.jsonl")
      while (target.exists()) {
        stamp += 1
        target = File(directory, "$BATCH_PREFIX$stamp-$lines.jsonl")
      }
      current.renameTo(target)
    }
    currentLines = 0
  }

  private fun oldestBatch(directory: File): File? =
    directory.listFiles().orEmpty()
      .mapNotNull { file -> batchName.matchEntire(file.name)?.let { file to it.groupValues[1].toLong() } }
      .minByOrNull { it.second }
      ?.first

  private fun totalBytes(directory: File): Long =
    directory.listFiles().orEmpty().sumOf { it.length() }
}
