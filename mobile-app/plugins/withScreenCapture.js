const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

const NATIVE_FILES = [
  'ScreenCaptureModule.kt',
  'ScreenCapturePackage.kt',
  'ScreenCaptureService.kt',
];

function withScreenCapture(config) {
  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    const permissions = manifest['uses-permission'] ?? [];
    for (const permission of [
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION',
    ]) {
      if (!permissions.some((entry) => entry.$['android:name'] === permission)) {
        permissions.push({ $: { 'android:name': permission } });
      }
    }
    manifest['uses-permission'] = permissions;

    const application = manifest.application?.[0];
    if (!application) {
      throw new Error('Android manifest is missing its application element.');
    }
    const services = application.service ?? [];
    if (!services.some((entry) => entry.$['android:name'] === '.ScreenCaptureService')) {
      services.push({
        $: {
          'android:name': '.ScreenCaptureService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'mediaProjection',
        },
      });
    }
    application.service = services;
    return modConfig;
  });

  config = withMainApplication(config, (modConfig) => {
    const contents = modConfig.modResults.contents;
    const registration = 'add(ScreenCapturePackage())';
    if (!contents.includes(registration)) {
      const packageList = /(PackageList\(this\)\.packages\.apply\s*\{)/;
      if (!packageList.test(contents)) {
        throw new Error('Could not find the React Native package list in MainApplication.');
      }
      modConfig.modResults.contents = contents.replace(
        packageList,
        `$1\n          ${registration}`,
      );
    }
    return modConfig;
  });

  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const packageName = modConfig.android.package;
      if (!packageName) {
        throw new Error('Set expo.android.package to enable screen capture.');
      }
      const packagePath = packageName.split('.').join(path.sep);
      const destination = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        packagePath,
      );
      fs.mkdirSync(destination, { recursive: true });

      for (const filename of NATIVE_FILES) {
        const source = path.join(__dirname, 'screen-capture', filename);
        const contents = fs
          .readFileSync(source, 'utf8')
          .replace(
            /^package com\.anonymous\.arbiterdatadonation$/m,
            `package ${packageName}`,
          );
        fs.writeFileSync(path.join(destination, filename), contents);
      }
      return modConfig;
    },
  ]);
}

module.exports = withScreenCapture;
