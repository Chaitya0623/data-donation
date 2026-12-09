// Installs the Android feed observer (an AccessibilityService plus its React
// Native bridge) into the generated android/ project during `expo prebuild`.
// android/ is generated and git-ignored: change native code here, never there.
const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

const SOURCE_DIR = path.join(__dirname, 'feed-observer');
const KOTLIN_FILES = [
  'FeedAccessibilityService.kt',
  'FeedObserverModule.kt',
  'FeedObserverPackage.kt',
  'SnapshotStore.kt',
];
const RESOURCE_FILES = [
  ['xml', 'feed_observer_service.xml'],
  ['values', 'feed_observer_strings.xml'],
];
const SERVICE_NAME = '.FeedAccessibilityService';
const TEMPLATE_PACKAGE = 'com.anonymous.arbiterdatadonation';

function withFeedObserverManifest(config) {
  return withAndroidManifest(config, (modConfig) => {
    const application = modConfig.modResults.manifest.application?.[0];
    if (!application) {
      throw new Error('Android manifest is missing its application element.');
    }
    const services = (application.service ?? []).filter(
      (entry) => entry.$['android:name'] !== SERVICE_NAME,
    );
    services.push({
      $: {
        'android:name': SERVICE_NAME,
        'android:label': '@string/feed_observer_label',
        'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            { $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } },
          ],
        },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.accessibilityservice',
            'android:resource': '@xml/feed_observer_service',
          },
        },
      ],
    });
    application.service = services;

    // Lets the app ask to be exempt from battery optimisation, so phone makers
    // do not stop feed reading in the background (see openBatterySettings).
    const manifest = modConfig.modResults.manifest;
    const permissions = manifest['uses-permission'] ?? [];
    const BATTERY = 'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS';
    if (!permissions.some((entry) => entry.$['android:name'] === BATTERY)) {
      permissions.push({ $: { 'android:name': BATTERY } });
    }
    manifest['uses-permission'] = permissions;
    return modConfig;
  });
}

function withFeedObserverPackage(config) {
  return withMainApplication(config, (modConfig) => {
    const contents = modConfig.modResults.contents;
    const registration = 'add(FeedObserverPackage())';
    if (contents.includes(registration)) return modConfig;
    const packageList = /(PackageList\(this\)\.packages\.apply\s*\{)/;
    if (!packageList.test(contents)) {
      throw new Error('Could not find the React Native package list in MainApplication.');
    }
    modConfig.modResults.contents = contents.replace(
      packageList,
      `$1\n          ${registration}`,
    );
    return modConfig;
  });
}

function withFeedObserverSources(config) {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const packageName = modConfig.android?.package;
      if (!packageName) {
        throw new Error('Set expo.android.package to install the feed observer.');
      }
      const main = path.join(modConfig.modRequest.platformProjectRoot, 'app', 'src', 'main');

      const javaDir = path.join(main, 'java', ...packageName.split('.'));
      fs.mkdirSync(javaDir, { recursive: true });
      for (const filename of KOTLIN_FILES) {
        const source = fs
          .readFileSync(path.join(SOURCE_DIR, filename), 'utf8')
          .replace(new RegExp(`^package ${TEMPLATE_PACKAGE.replace(/\./g, '\\.')}$`, 'm'), `package ${packageName}`);
        fs.writeFileSync(path.join(javaDir, filename), source);
      }

      for (const [folder, filename] of RESOURCE_FILES) {
        const resDir = path.join(main, 'res', folder);
        fs.mkdirSync(resDir, { recursive: true });
        fs.copyFileSync(path.join(SOURCE_DIR, 'res', folder, filename), path.join(resDir, filename));
      }
      return modConfig;
    },
  ]);
}

module.exports = function withFeedObserver(config) {
  config = withFeedObserverManifest(config);
  config = withFeedObserverPackage(config);
  return withFeedObserverSources(config);
};
