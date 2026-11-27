export interface MeasuredTab {
  value: string;
  width: number;
}
export interface TabSpacing {
  tabGap?: number;
  listPadding?: number;
  moreGap?: number;
}
/** Preserve order, keep the active section visible, and use remaining space for other sections. */
export function fitOverflowTabs(
  items: readonly MeasuredTab[],
  available: number,
  moreWidth: number,
  selected: string,
  spacing: TabSpacing = {},
) {
  const { tabGap = 4, listPadding = 6, moreGap = 8 } = spacing;
  const rowWidth = (values: Set<string>) =>
    listPadding +
    items.reduce(
      (n, item) => n + (values.has(item.value) ? item.width : 0),
      0,
    ) +
    Math.max(0, values.size - 1) * tabGap;
  const all = new Set(items.map((item) => item.value));
  if (rowWidth(all) <= available)
    return { visible: [...all], overflow: [] as string[] };
  const active = items.find((item) => item.value === selected) ?? items[0];
  const visible = new Set(active ? [active.value] : []),
    budget = Math.max(0, available - moreWidth - moreGap);
  for (const item of items) {
    if (visible.has(item.value)) continue;
    const next = new Set([...visible, item.value]);
    if (rowWidth(next) <= budget) visible.add(item.value);
  }
  return {
    visible: items
      .filter((item) => visible.has(item.value))
      .map((item) => item.value),
    overflow: items
      .filter((item) => !visible.has(item.value))
      .map((item) => item.value),
  };
}
