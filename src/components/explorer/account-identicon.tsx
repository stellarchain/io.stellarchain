import { Avatar, AvatarFallback } from "@/components/ui/avatar";

// Same mirrored pixel pattern as the reference project. Only its colors use
// this project's shadcn chart tokens; the seed never supplies financial data.
function seed(value: number) {
  let hash = 7;
  for (const c of String(value)) hash = (hash * 31 + c.charCodeAt(0)) % 100003;
  const mixed = Math.sin(hash * 127.1 + 311.7) * 43758.5453;
  return mixed - Math.floor(mixed);
}
export function AccountIdenticon({
  id,
  size = "default",
}: {
  id: string;
  size?: "xs" | "sm" | "default" | "lg";
}) {
  let hash = 5;
  for (const c of id) hash = (hash * 33 + c.charCodeAt(0)) % 99991;
  const cells: [number, number][] = [];
  for (let row = 0; row < 5; row++)
    for (let col = 0; col < 3; col++) {
      if (seed(hash + row * 3 + col) > 0.5) {
        cells.push([row, col]);
        if (col < 2) cells.push([row, 4 - col]);
      }
    }
  const color = [
    "var(--primary)",
    "var(--chart-2)",
    "var(--chart-3)",
    "var(--chart-4)",
    "var(--chart-5)",
  ][hash % 5];
  return (
    <Avatar size={size}>
      <AvatarFallback>
        <svg viewBox="0 0 7 7" className="size-full" aria-hidden="true">
          {cells.map(([r, c]) => (
            <rect
              key={r + ":" + c}
              x={c + 1}
              y={r + 1}
              width={0.92}
              height={0.92}
              rx={0.22}
              fill={color}
            />
          ))}
        </svg>
      </AvatarFallback>
    </Avatar>
  );
}

/** An identicon on a 48px squircle tile: the avatar of an account or contract header. */
export function IdenticonTile({ id }: { id: string }) {
  return (
    <span className="grid size-12 shrink-0 place-items-center rounded-[15px] bg-widget-surface ring-1 ring-widget-ring ring-inset [&_[data-slot=avatar]]:size-[34px]">
      <AccountIdenticon id={id} size="lg" />
    </span>
  );
}
