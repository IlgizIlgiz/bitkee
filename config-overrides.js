const webpack = require("webpack");

module.exports = function override(config) {
  const fallback = config.resolve.fallback || {};
  Object.assign(fallback, {
    crypto: require.resolve("crypto-browserify"),
    stream: require.resolve("stream-browserify"),
    assert: require.resolve("assert"),
    http: require.resolve("stream-http"),
    https: require.resolve("https-browserify"),
    os: require.resolve("os-browserify"),
    url: require.resolve("url"),
  });
  config.resolve.fallback = fallback;
  config.plugins = (config.plugins || []).concat([
    new webpack.ProvidePlugin({
      process: "process/browser",
      Buffer: ["buffer", "Buffer"],
    }),
  ]);
  config.ignoreWarnings = [/Failed to parse source map/];
  // bitcoinjs-lib 3 checks these constructor names when building signatures.
  const terser = config.optimization?.minimizer?.find(plugin => plugin.constructor.name === 'TerserPlugin');
  const terserOptions = terser?.options.minimizer.options;
  if (terserOptions && !terserOptions.keep_fnames) {
    terserOptions.keep_fnames = /^(BigInteger|Point)$/;
  }
  config.module.rules.push({
    test: /\.(js|mjs|jsx)$/,
    enforce: "pre",
    loader: require.resolve("source-map-loader"),
    resolve: {
      fullySpecified: false,
    },
  });
  // Ensure assets (including workers) load from root to avoid duplicated paths
  config.output = config.output || {};
  config.output.publicPath = '/';
  return config;
};
