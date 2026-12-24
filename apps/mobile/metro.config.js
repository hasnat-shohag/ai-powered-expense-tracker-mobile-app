const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Icons are imported one by one so unused ones stay out of the bundle. Metro does
// not read package "exports" here, so map each icon path to its file.
const lucideIcons = path.join(path.dirname(require.resolve("lucide-react-native")), "../esm/icons");

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const icon = moduleName.match(/^lucide-react-native\/icons\/([a-z0-9-]+)$/);
  if (icon) return { type: "sourceFile", filePath: path.join(lucideIcons, `${icon[1]}.mjs`) };
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
