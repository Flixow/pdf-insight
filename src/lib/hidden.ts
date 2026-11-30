export type HiddenReason = 'contrast' | 'tiny' | 'offpage';

export interface ItemGeometry {
  x: number;
  baselineY: number;
  width: number;
  heightPt: number;
  pageWidth: number;
  pageHeight: number;
}

export interface Luminance {
  min: number;
  max: number;
}

export const MIN_VISIBLE_RANGE = 48;
export const MIN_VISIBLE_HEIGHT_PT = 2.5;

export function classifyHidden(
  geometry: ItemGeometry,
  luminance: Luminance | null,
): HiddenReason | null {
  const { x, baselineY, width, heightPt, pageWidth, pageHeight } = geometry;
  if (
    x + width < 0 ||
    x > pageWidth ||
    baselineY < 0 ||
    baselineY - heightPt > pageHeight
  ) {
    return 'offpage';
  }
  if (heightPt < MIN_VISIBLE_HEIGHT_PT) return 'tiny';
  if (luminance && luminance.max - luminance.min < MIN_VISIBLE_RANGE) {
    return 'contrast';
  }
  return null;
}

export function luminanceRange(pixels: Uint8ClampedArray, step = 4): Luminance {
  let min = 255;
  let max = 0;
  for (let index = 0; index + 2 < pixels.length; index += 4 * step) {
    const r = pixels[index] ?? 0;
    const g = pixels[index + 1] ?? 0;
    const b = pixels[index + 2] ?? 0;
    const value = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max };
}

export const MIN_TEXT_LAYER_CHARS = 40;

export function needsOcr(visibleText: string): boolean {
  return visibleText.replace(/\s+/g, '').length < MIN_TEXT_LAYER_CHARS;
}
