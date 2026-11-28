const port = Number(process.env.PORT || 1880);

// Node-RED 5 prints 127.0.0.1 in its banner when uiHost is 0.0.0.0, but the
// actual server.listen() call uses uiHost. Log the real bind explicitly.
console.log(`[tagly-node-red] binding 0.0.0.0:${port}`);

module.exports = {
  uiPort: port,
  uiHost: "0.0.0.0",
  flowFile: "flows.json",
  httpNodeRoot: "/",
  // The Render URL is public. Keep the editor disabled; edit flows.json in the
  // repo and redeploy instead of exposing an unauthenticated admin UI.
  disableEditor: true,
};
