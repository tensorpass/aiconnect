// Checks whether an element's bounding box is completely covered by an open overlay layer
// (e.g., a docked side panel on desktop) so keyboard focus never lands on an invisible control
// behind the panel (WCAG 2.2 SC 2.4.11 Focus Not Obscured).

export interface BoxRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export function isObscuredByLayer(target: BoxRect, layer: BoxRect): boolean {
  if (layer.width <= 0 || layer.height <= 0) {
    return false;
  }
  if (target.width <= 0 && target.height <= 0) {
    return false;
  }
  return (
    target.left >= layer.left &&
    target.right <= layer.right &&
    target.top >= layer.top &&
    target.bottom <= layer.bottom
  );
}
