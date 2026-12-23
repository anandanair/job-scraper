export type SwipeAction = "keep" | "pass" | null;

/** Pixels before a touch counts as a drag instead of a tap. */
export const DRAG_START_PX = 8;

/**
 * What letting go of a card means: far enough sideways, or a quick flick, decides; anything else
 * puts it back. Right keeps, left passes. A slow drag back towards the middle never decides.
 */
export function swipeAction(dx: number, width: number, msHeld: number): SwipeAction {
  const distance = Math.abs(dx);
  const far = distance > Math.min(140, width * 0.3);
  const flick = distance > 48 && msHeld < 250;
  if (!far && !flick) return null;
  return dx > 0 ? "keep" : "pass";
}
