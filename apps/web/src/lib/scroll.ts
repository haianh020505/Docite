/** scrollIntoView does not know about prefers-reduced-motion by itself. */
export function glide(): ScrollBehavior {
  return matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}
