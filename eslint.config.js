"use strict";

const globals = require("globals");
const noUnsanitized = require("eslint-plugin-no-unsanitized");

module.exports = [
  {
    ignores: [
      "node_modules/**",
      "extension/lib/jszip.min.js",
      "test-results/**",
      "playwright-report/**",
      "temp/**",
      "document/**",
      "official/**"
    ]
  },
  {
    files: ["extension/**/*.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "script",
      globals: Object.assign({}, globals.browser, globals.webextensions, {
        chrome: "readonly",
        module: "readonly",
        require: "readonly",
        importScripts: "readonly"
      })
    },
    plugins: { "no-unsanitized": noUnsanitized },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["warn", { args: "none", caughtErrors: "none", varsIgnorePattern: "^_" }],
      "no-unsanitized/property": "error",
      "no-unsanitized/method": "error"
    }
  },
  {
    files: ["tests/**/*.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "commonjs",
      globals: Object.assign({}, globals.node, globals.browser, { chrome: "readonly" })
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["warn", { args: "none", caughtErrors: "none" }]
    }
  }
];
