// The iPhone app is called Paint Pour; the website keeps Paintris for now.
// One place decides which name the player sees.
export const IS_NATIVE = process.env.NEXT_PUBLIC_PAINTRIS_NATIVE === "1";
export const GAME_NAME = IS_NATIVE ? "Paint Pour" : "Paintris";

/** Link to one of the bundled info pages. The app's web view serves any
 *  path without a file extension as the game itself (single-page fallback),
 *  so inside the app the link has to name the file. */
export const pageHref = (page: "privacy" | "support") =>
  IS_NATIVE ? `/${page}/index.html` : `/${page}/`;
