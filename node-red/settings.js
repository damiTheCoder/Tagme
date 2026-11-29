const port = Number(process.env.PORT || 1880);

// Printed by Node-RED as soon as it loads this file, before it binds the port.
console.log(`[BOOT] settings.js loaded — binding 0.0.0.0:${port}`);

module.exports = {
  uiPort: port,
  // Render routes traffic to the container's public interface, not localhost.
  uiHost: "0.0.0.0",
  flowFile: "flows.json",
  httpNodeRoot: "/",
  // Keep `require` available inside function nodes (built-ins only here).
  functionExternalModules: true,
  // The Render URL is public. Keep the editor disabled; edit flows.json in the
  // repo and redeploy instead of exposing an unauthenticated admin UI.
  disableEditor: true,
};
