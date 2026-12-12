package com.anonymous.arbiterdatadonation

import android.accessibilityservice.AccessibilityService
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.text.Spanned
import android.text.style.URLSpan
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject

/**
 * Reads the on-screen text of supported social apps (the same information
 * TalkBack reads aloud) while the donor has collection switched on.
 *
 * Privacy rules applied here, before anything is written to disk:
 *  - only the packages in res/xml/feed_observer_service.xml deliver events;
 *  - nothing is read while collection is paused;
 *  - editable and password fields are never read (no typed text, ever);
 *  - screens whose window class looks like messages, stories, notifications,
 *    settings, login or compose are skipped entirely.
 *
 * Snapshots are raw on-device intermediates. The JS layer parses them into
 * post sightings, applies the eligibility rule and deletes the raw batch.
 */
class FeedAccessibilityService : AccessibilityService() {
  private val handler = Handler(Looper.getMainLooper())
  private var captureScheduled = false
  private var lastScreenClass = ""
  private var lastSnapshotSignature = 0
  private val captureRunnable = Runnable { capture() }

  override fun onServiceConnected() {
    super.onServiceConnected()
    connected = true
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return
    val app = event.packageName?.toString() ?: return
    if (app !in PLATFORM_PACKAGES) return
    if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
      lastScreenClass = event.className?.toString().orEmpty()
    }
    if (!SnapshotStore.isCollecting(this)) return

    // Throttle, not debounce: a continuous scroll still yields a snapshot
    // every CAPTURE_INTERVAL_MS instead of none until the scroll stops.
    if (!captureScheduled) {
      captureScheduled = true
      handler.postDelayed(captureRunnable, CAPTURE_INTERVAL_MS)
    }
  }

  private fun capture() {
    captureScheduled = false
    if (!SnapshotStore.isCollecting(this)) return
    val root = rootInActiveWindow ?: return
    try {
      val app = root.packageName?.toString() ?: return
      if (app !in PLATFORM_PACKAGES) return
      if (isBlockedScreen(lastScreenClass) || hasSearchBox(root, app) || !onFeedTab(root, app)) {
        SnapshotStore.countBlocked(this)
        return
      }

      val nodes = JSONArray()
      collect(root, nodes, 0)
      if (nodes.length() == 0) return
      if (showsPrivateLibrary(nodes) || !onLabelledFeedTab(nodes, app)) {
        SnapshotStore.countBlocked(this)
        return
      }

      val signature = nodes.toString().hashCode()
      if (signature == lastSnapshotSignature) return
      lastSnapshotSignature = signature

      val snapshot = JSONObject()
        .put("v", 1)
        .put("app", app)
        .put("at", System.currentTimeMillis())
        .put("screen", lastScreenClass)
        .put("nodes", nodes)
      SnapshotStore.append(this, app, snapshot.toString())
    } catch (error: Exception) {
      android.util.Log.w(TAG, "Could not read the screen.", error)
    } finally {
      recycle(root)
    }
  }

  private fun collect(node: AccessibilityNodeInfo, out: JSONArray, depth: Int) {
    if (out.length() >= MAX_NODES || depth > MAX_DEPTH) return
    if (!node.isVisibleToUser) return
    if (node.isEditable || node.isPassword) return
    // The donor's own input can also sit in views that are not marked
    // editable: YouTube shows a submitted query in a plain view
    // (search_query) and lists typed-ahead suggestions (edit_suggestion).
    // Skip those, and anything that is a text-entry widget by class.
    if (isInputView(node)) return

    val text = node.text?.toString()?.trim().orEmpty()
    val description = node.contentDescription?.toString()?.trim().orEmpty()
    if (text.isNotEmpty() || description.isNotEmpty()) {
      val bounds = Rect()
      node.getBoundsInScreen(bounds)
      val entry = JSONObject()
      if (text.isNotEmpty()) entry.put("t", text.take(MAX_TEXT))
      if (description.isNotEmpty()) entry.put("d", description.take(MAX_TEXT))
      node.viewIdResourceName?.substringAfter(":id/")?.let { entry.put("id", it) }
      // Which tab is selected tells which feed this is (Home, Reels, Shorts).
      if (isSelectedNode(node, description)) entry.put("s", 1)
      linkTargets(node.text).takeIf { it.isNotEmpty() }?.let { entry.put("u", JSONArray(it)) }
      entry.put("b", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
      out.put(entry)
    }

    for (index in 0 until node.childCount) {
      val child = node.getChild(index) ?: continue
      try {
        collect(child, out, depth + 1)
      } finally {
        recycle(child)
      }
    }
  }

  /**
   * Web addresses behind link spans in a node's text (Android keeps URLSpans
   * for accessibility services). Only http(s) links in public post text:
   * other schemes (mailto:, tel:, app links) are dropped.
   */
  private fun linkTargets(text: CharSequence?): List<String> {
    if (text !is Spanned) return emptyList()
    return text.getSpans(0, text.length, URLSpan::class.java)
      .mapNotNull { it.url }
      .filter { it.startsWith("https://", ignoreCase = true) || it.startsWith("http://", ignoreCase = true) }
      .distinct()
      .take(MAX_LINKS)
  }

  /**
   * A screen with a search box shows what the donor typed (the query, and
   * typed-ahead suggestions in plain views) or results chosen by that query.
   * Searching is the donor's own action, so the whole screen is skipped.
   */
  private fun hasSearchBox(root: AccessibilityNodeInfo, app: String): Boolean =
    SEARCH_BOX_IDS.any { id ->
      val matches = root.findAccessibilityNodeInfosByViewId("$app:id/$id")
      val found = matches.any { it.isVisibleToUser }
      matches.forEach { recycle(it) }
      found
    }

  /**
   * Instagram opens Messages, Search and the donor's profile inside its main
   * screen, so the screen class does not tell them apart. For apps listed in
   * FEED_TABS, a screen is read only while one of the feed tabs (Home, Reels)
   * is the selected tab. No visible tab bar (a post, comments, a full-screen
   * viewer opened from elsewhere) also means no reading, and so does a sheet
   * open over the feed.
   */
  private fun onFeedTab(root: AccessibilityNodeInfo, app: String): Boolean {
    val tabs = FEED_TABS[app] ?: return true
    // A sheet over the feed (comments, likes, post options) is not the feed.
    val overlays = root.findAccessibilityNodeInfosByViewId("$app:id/background_dimmer")
    val sheetOpen = overlays.any { it.isVisibleToUser }
    overlays.forEach { recycle(it) }
    if (sheetOpen) return false
    return tabs.any { id ->
      val matches = root.findAccessibilityNodeInfosByViewId("$app:id/$id")
      val selected = matches.any { it.isVisibleToUser && it.isSelected }
      matches.forEach { recycle(it) }
      selected
    }
  }

  /**
   * Facebook, TikTok, LinkedIn, Reddit and Truth Social keep notifications, inboxes, friends lists
   * and profiles as tabs of the same screen, and their tab views have no
   * stable ids. For apps in FEED_TAB_LABELS a screen is read only while a tab
   * whose label names a feed is selected. No selected feed tab (the tab bar
   * hidden, a post or comments opened full screen) means no reading.
   */
  private fun onLabelledFeedTab(nodes: JSONArray, app: String): Boolean {
    val feedTab = FEED_TAB_LABELS[app] ?: return true
    for (index in 0 until nodes.length()) {
      val entry = nodes.getJSONObject(index)
      if (entry.optInt("s") != 1) continue
      val label = entry.optString("d").ifEmpty { entry.optString("t") }
      if (feedTab.containsMatchIn(label)) return true
    }
    return false
  }

  /**
   * Selected, as the view reports it or as its state description says
   * ("Selected", Android 11+). Some apps instead end the description with
   * ", selected".
   */
  private fun isSelectedNode(node: AccessibilityNodeInfo, description: String): Boolean {
    if (node.isSelected) return true
    val state = if (android.os.Build.VERSION.SDK_INT >= 30) node.stateDescription?.toString().orEmpty() else ""
    return listOf(state, description).any { SELECTED_STATE.containsMatchIn(it) && !NOT_SELECTED_STATE.containsMatchIn(it) }
  }

  /**
   * The donor's own library: watch history, likes, saves, playlists. Apps do
   * not change window class for these, so they are recognised by their
   * labels. What a donor watched or liked is their own action: never kept.
   */
  private fun showsPrivateLibrary(nodes: JSONArray): Boolean {
    for (index in 0 until nodes.length()) {
      val entry = nodes.getJSONObject(index)
      val label = entry.optString("t").ifEmpty { entry.optString("d") }
      if (label in PRIVATE_LIBRARY_LABELS) return true
    }
    return false
  }

  private fun isInputView(node: AccessibilityNodeInfo): Boolean {
    val className = node.className?.toString().orEmpty()
    if (INPUT_CLASSES.any { className.endsWith(it) }) return true
    val id = node.viewIdResourceName?.substringAfter(":id/")?.lowercase() ?: return false
    return INPUT_ID_TOKENS.any { id.contains(it) }
  }

  @Suppress("DEPRECATION")
  private fun recycle(node: AccessibilityNodeInfo) {
    // A no-op from Android 13; still required below it.
    node.recycle()
  }

  override fun onInterrupt() = Unit

  override fun onDestroy() {
    handler.removeCallbacks(captureRunnable)
    connected = false
    super.onDestroy()
  }

  companion object {
    private const val TAG = "FeedAccessibility"
    private const val CAPTURE_INTERVAL_MS = 800L
    private const val MAX_NODES = 400
    private const val MAX_DEPTH = 40
    private const val MAX_TEXT = 2_000
    private const val MAX_LINKS = 5

    /** Keep in sync with packageNames in res/xml/feed_observer_service.xml. */
    val PLATFORM_PACKAGES = setOf(
      "com.instagram.android",
      "com.twitter.android",
      "com.google.android.youtube",
      "com.facebook.katana",
      "com.zhiliaoapp.musically",
      "com.ss.android.ugc.trill",
      "com.linkedin.android",
      "com.reddit.frontpage",
      "com.truthsocial.android.app",
    )

    private val BLOCKED_SCREEN_TOKENS = listOf(
      "direct", "message", "inbox", "chat", "thread",
      "story", "stories", "notification", "settings",
      "login", "signup", "password", "compose", "camera",
    )

    private val PRIVATE_LIBRARY_LABELS = setOf(
      "History", "Watch history", "Liked videos", "Watch later", "Your videos",
      "Playlists", "Saved", "Bookmarks", "Your activity", "How you'll appear",
    )
    /** Apps whose feeds are tabs of one screen: the tab ids that are feeds. */
    private val FEED_TABS = mapOf(
      "com.instagram.android" to listOf("feed_tab", "clips_tab"),
    )
    /**
     * Apps whose feed tabs are known only by label: the selected tab must
     * match. TikTok's bottom Home tab holds For You and Following; Inbox,
     * Friends and Profile are other tabs. Kept in step with LABELLED_TABS in
     * src/core/surface.ts. Untested on real screens: if a tab bar does not
     * report its selected tab, that app gives nothing (it fails closed).
     */
    private val FEED_TAB_LABELS = mapOf(
      "com.facebook.katana" to Regex("^(Home|Video|Reels|Watch)\\b", RegexOption.IGNORE_CASE),
      "com.zhiliaoapp.musically" to Regex("^(Home|For You|Following)\\b", RegexOption.IGNORE_CASE),
      "com.ss.android.ugc.trill" to Regex("^(Home|For You|Following)\\b", RegexOption.IGNORE_CASE),
      "com.linkedin.android" to Regex("^(Home|Video)\\b", RegexOption.IGNORE_CASE),
      "com.reddit.frontpage" to Regex("^(Home|Popular)\\b", RegexOption.IGNORE_CASE),
      "com.truthsocial.android.app" to Regex("^(Home|Feed|For You|Following)\\b", RegexOption.IGNORE_CASE),
    )
    private val SELECTED_STATE = Regex("(^|[,\\s])selected\\b", RegexOption.IGNORE_CASE)
    private val NOT_SELECTED_STATE = Regex("(not|un)\\s*selected", RegexOption.IGNORE_CASE)
    private val SEARCH_BOX_IDS = listOf("search_query", "search_edit_text", "search_src_text", "search_box")
    private val INPUT_CLASSES = listOf("EditText", "AutoCompleteTextView", "SearchView")
    private val INPUT_ID_TOKENS = listOf("search_query", "search_edit", "search_src", "suggestion", "query")

    fun isBlockedScreen(screenClass: String): Boolean {
      val lower = screenClass.lowercase()
      return BLOCKED_SCREEN_TOKENS.any { lower.contains(it) }
    }

    @Volatile
    var connected = false
      private set
  }
}
