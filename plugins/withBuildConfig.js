const { withAppBuildGradle } = require('@expo/config-plugins');

/**
 * Expo's generated MainActivity/MainApplication reference BuildConfig fields, but the current
 * prebuild template does not enable the buildConfig feature or define IS_NEW_ARCHITECTURE_ENABLED.
 * Keep both in the generated Gradle file so clean prebuilds compile.
 */
module.exports = function withBuildConfig(config) {
  return withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;

    if (/buildFeatures\s*\{[\s\S]*?buildConfig\s*=?\s*true/.test(contents)) {
      // Already enabled.
    } else if (contents.includes('buildFeatures {')) {
      contents = contents.replace(
        /buildFeatures\s*\{/,
        'buildFeatures {\n        buildConfig = true',
      );
    } else {
      contents = contents.replace(
        /(namespace\s+['"][^'"]+['"]\s*\n)/,
        `$1\n    buildFeatures {\n        buildConfig = true\n    }\n`,
      );
    }

    if (!contents.includes('IS_NEW_ARCHITECTURE_ENABLED')) {
      contents = contents.replace(
        /(\n\s*versionName\s+["'][^"']+["']\s*\n)/,
        `$1\n        buildConfigField "boolean", "IS_NEW_ARCHITECTURE_ENABLED", (findProperty('newArchEnabled') == 'true').toString()\n`,
      );
    }

    config.modResults.contents = contents;
    return config;
  });
};
