// Only the emulator's loopback development transport may use ws://.
const fs = require("node:fs");
const path = require("node:path");
const {
  withAndroidManifest,
  withDangerousMod,
} = require("expo/config-plugins");
module.exports = function loopback(config) {
  config = withAndroidManifest(config, (project) => {
    project.modResults.manifest.application[0].$[
      "android:networkSecurityConfig"
    ] = "@xml/practice_network_security";
    return project;
  });
  return withDangerousMod(config, [
    "android",
    async (project) => {
      const folder = path.join(
        project.modRequest.platformProjectRoot,
        "app/src/main/res/xml",
      );
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(
        path.join(folder, "practice_network_security.xml"),
        '<network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">127.0.0.1</domain><domain includeSubdomains="false">localhost</domain></domain-config></network-security-config>',
      );
      return project;
    },
  ]);
};
