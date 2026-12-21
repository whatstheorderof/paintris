// The iPhone app is called Paint Pour; the website keeps Paintris for now.
// One place decides which name the player sees.
export const IS_NATIVE = process.env.NEXT_PUBLIC_PAINTRIS_NATIVE === "1";
export const GAME_NAME = IS_NATIVE ? "Paint Pour" : "Paintris";
