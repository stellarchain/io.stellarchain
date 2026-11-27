/**
 * A live figure whose changed characters settle in from below. Each character
 * is keyed by position and glyph, so only the ones that changed re-animate.
 * Presentational: the surrounding control carries the accessible name.
 */
export function Ticker({ value, className }: { value: string; className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      {[...value].map((char, index) => (
        <span key={`${index}:${char}`} className="tick motion-reduce:animate-none">
          {char}
        </span>
      ))}
    </span>
  );
}
