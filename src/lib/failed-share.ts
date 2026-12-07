/** A quiet period's bars would fill the plot if the scale followed them, so the axis never tops out below this share. */
const MIN_SCALE = 0.1;

/**
 * The failed-share chart's scale and its peak, kept apart. `top` is where the
 * axis ends and has a floor; `peak` is the highest share any day measured, and
 * `peakIndex` is that day (the earliest on a tie). With no measured day there is
 * no peak: the floor is a scale, never a reading.
 */
export function failedShareScale(shares: readonly (number | null)[]): { top: number; peak: number | null; peakIndex: number | null } {
  let peak: number | null = null, peakIndex: number | null = null;
  shares.forEach((share, index) => {
    if (share === null || !Number.isFinite(share) || share < 0) return;
    if (peak === null || share > peak) { peak = share; peakIndex = index; }
  });
  return { top: Math.max(MIN_SCALE, peak ?? 0), peak, peakIndex };
}
