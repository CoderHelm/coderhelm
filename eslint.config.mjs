import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = [
  // The vendored Floorplan viewer is third-party code, never edited; the
  // viewer parts are generated from it (dashboard/scripts/floorplan-frame.mjs).
  { ignores: [".next/", "docs/", "dashboard/vendor/", "dashboard/public/app-map/viewer.js"] },
  ...nextCoreWebVitals,
  {
    // eslint-config-next 16 brings eslint-plugin-react-hooks 7, whose React
    // Compiler rules are new errors across existing code. They stay off until
    // that code is moved over in its own change; the hooks rules this config
    // had before (rules-of-hooks, exhaustive-deps) still run.
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      "react-hooks/purity": "off",
      "react-hooks/immutability": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/static-components": "off",
    },
  },
  {
    // Signing out and leaving a support view load the page in full on
    // purpose, so no client state outlives them.
    files: ["dashboard/src/components/client-shell.tsx", "dashboard/src/components/support-access.tsx"],
    rules: { "@next/next/no-location-assign-relative-destination": "off" },
  },
];

export default eslintConfig;
