// Dynamic config on top of app.json.
// APP_VARIANT=development gives the iOS development build its own bundle ID and
// name, so it installs ALONGSIDE the TestFlight (production) app instead of
// replacing it. Production and preview builds are untouched.
module.exports = ({ config }) => {
  const IS_DEV = process.env.APP_VARIANT === "development";
  return {
    ...config,
    name: IS_DEV ? "Soul Climbing Dev" : config.name,
    ios: {
      ...config.ios,
      bundleIdentifier: IS_DEV
        ? `${config.ios.bundleIdentifier}.dev`
        : config.ios.bundleIdentifier,
    },
  };
};
