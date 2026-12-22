// The iPhone app is called Paint Pour; the website keeps Paintris for now.
// One place decides which name the player sees.
export const IS_NATIVE = process.env.NEXT_PUBLIC_PAINTRIS_NATIVE === "1";
export const GAME_NAME = IS_NATIVE ? "Paint Pour" : "Paintris";

/** The app on an iPad. Its web view reports itself as a Mac with a touch
 *  screen. Only call it in screens drawn after loading, not while prerendering. */
export const isIPad = () =>
  IS_NATIVE && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1 && /iPad|Macintosh/.test(navigator.userAgent);

/** Link to one of the bundled info pages. The app's web view serves any
 *  path without a file extension as the game itself (single-page fallback),
 *  so inside the app the link has to name the file. */
export const pageHref = (page: "privacy" | "support") =>
  IS_NATIVE ? `/${page}/index.html` : `/${page}/`;

/** Contact address for players: the support page, privacy policy and App
 *  Store listing all use this one. Change it here when it moves. */
export const SUPPORT_EMAIL = "deathbyleisure@gmail.com";
export const supportMailto = () =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`${GAME_NAME} support`)}`;
