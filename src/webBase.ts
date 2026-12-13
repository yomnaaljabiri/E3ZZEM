// When the web build is hosted under an arbitrary path (e.g. an embedded preview),
// start the router at "/" so the app opens on its first screen.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  try {
    const known = /^\/(|onboarding|photos|habits|quran|friends|profile|day\/\d+|session\/read|session\/memorize|prayer|plan|new-month|settings|add-friends|reset-password|challenge\/.+|moment\/.+|friend\/.+)$/;
    if (!known.test(window.location.pathname)) window.history.replaceState(null, '', '/' + window.location.hash);
  } catch {
    /* ignore */
  }
}
export {};
