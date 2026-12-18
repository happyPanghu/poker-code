const fs = require("node:fs/promises");
const path = require("node:path");
const { withAndroidStyles, withDangerousMod } = require("expo/config-plugins");

function applyStyles(styles) {
  const put = (group, key, value) => {
    const style = styles.resources.style.find(
      (entry) => entry.$.name === group,
    );
    if (!style) return;
    style.item = (style.item || []).filter((entry) => entry.$.name !== key);
    style.item.push({ $: { name: key }, _: value });
  };
  put("AppTheme", "android:windowLightNavigationBar", "true");
  put(
    "Theme.App.SplashScreen",
    "android:windowBackground",
    "@drawable/pine_launch_background",
  );
  put(
    "Theme.App.SplashScreen",
    "android:windowSplashScreenBackground",
    "#f2f5fa",
  );
  put(
    "Theme.App.SplashScreen",
    "android:windowSplashScreenAnimatedIcon",
    "@mipmap/ic_launcher_foreground",
  );
  return styles;
}
async function writeLaunchDrawable(platformRoot) {
  const dir = path.join(platformRoot, "app", "src", "main", "res", "drawable");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, "pine_launch_background.xml"),
    `<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item><shape><solid android:color="#f2f5fa" /></shape></item>
  <item android:gravity="center" android:width="96dp" android:height="96dp" android:drawable="@mipmap/ic_launcher_foreground" />
</layer-list>\n`,
  );
}
module.exports = function brand(config) {
  config = withAndroidStyles(config, (c) => {
    c.modResults = applyStyles(c.modResults);
    return c;
  });
  return withDangerousMod(config, [
    "android",
    async (c) => {
      await writeLaunchDrawable(c.modRequest.platformProjectRoot);
      return c;
    },
  ]);
};
module.exports.applyStyles = applyStyles;
module.exports.writeLaunchDrawable = writeLaunchDrawable;
