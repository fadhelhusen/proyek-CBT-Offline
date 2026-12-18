const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Mencegah error Windows MAX_PATH (260 karakter) pada Ninja/CMake saat build
 * Android lokal (khususnya react-native-gesture-handler / codegen C++).
 * Hanya aktif saat dijalankan di OS Windows; aman untuk EAS Linux/macOS.
 */
function withAndroidShortCxxPath(config) {
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    if (!contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      const cmakeArgsSnippet = `
        if (System.getProperty('os.name').toLowerCase().contains('windows')) {
            externalNativeBuild {
                cmake {
                    arguments "-DCMAKE_OBJECT_PATH_MAX=235"
                }
            }
        }`;

      if (contents.includes('REACT_NATIVE_RELEASE_LEVEL')) {
        contents = contents.replace(
          /(buildConfigField[^\n]*REACT_NATIVE_RELEASE_LEVEL[^\n]*)/,
          `$1${cmakeArgsSnippet}`
        );
      } else {
        contents = contents.replace(
          /(versionName\s+["'][^"']+["'])/,
          `$1${cmakeArgsSnippet}`
        );
      }
    }

    if (!contents.includes('buildStagingDirectory')) {
      const stagingSnippet = `    if (System.getProperty('os.name').toLowerCase().contains('windows')) {
        externalNativeBuild {
            cmake {
                buildStagingDirectory file("C:/c")
            }
        }
    }
    signingConfigs {`;

      contents = contents.replace(/^\s*signingConfigs\s*\{/m, stagingSnippet);
    }

    mod.modResults.contents = contents;
    return mod;
  });
}

module.exports = withAndroidShortCxxPath;
