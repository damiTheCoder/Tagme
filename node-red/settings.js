module.exports = {
  uiPort: process.env.PORT || 1880,
  uiHost: "0.0.0.0",
  flowFile: "flows.json",
  // The Render URL is public. Keep the editor disabled; edit flows.json in the
  // repo and redeploy instead of exposing an unauthenticated admin UI.
  disableEditor: true,
};
