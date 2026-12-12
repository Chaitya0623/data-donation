// The iOS feed reader: a ReplayKit broadcast upload extension. While the donor
// has a screen broadcast running to "Arbiter", iOS hands this extension the
// screen frames; it reads their text on the phone (Apple Vision), keeps only
// recognised feed screens as text snapshots, and never stores a frame.
// Built by @bacons/apple-targets at prebuild (see docs/ios.md).

/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'broadcast-upload',
  name: 'ArbiterBroadcast',
  displayName: 'Arbiter feed donation',
  // The app's picker button names this id: keep in sync with FeedObserverModule.swift.
  bundleIdentifier: '.broadcast',
  deploymentTarget: '16.0',
  frameworks: ['ReplayKit', 'Vision', 'CoreMedia', 'CoreVideo'],
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
});
