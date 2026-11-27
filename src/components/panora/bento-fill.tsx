"use client";

import { useLayoutEffect } from "react";
import { fillSpans } from "@/lib/bento-fill";

const SPAN = /^span (\d+)$/;

/** A board's grid items: its children, looking through `display: contents` groups. */
function gridItems(parent: Element, out: HTMLElement[] = []) {
  for (const child of parent.children) {
    if (!(child instanceof HTMLElement)) continue;
    const { display, position } = getComputedStyle(child);
    if (display === "none" || position === "absolute" || position === "fixed") continue;
    if (display === "contents") gridItems(child, out);
    else out.push(child);
  }
  return out;
}

/** Reads a declared span; null when the item is pinned to a grid line. */
function span(start: string, end: string) {
  const declared = SPAN.exec(start) ?? SPAN.exec(end);
  if (declared) return Number(declared[1]);
  return start === "auto" && end === "auto" ? 1 : null;
}

/** The column count a board is laid out in; 0 while it is not displayed. */
const columnsOf = (board: HTMLElement) => (board.clientWidth ? getComputedStyle(board).gridTemplateColumns.split(" ").length : 0);

/** A structural selector for `element` under `host`: a chain of `:nth-child()`. */
function pathTo(element: Element, host: Element, root: string) {
  const steps: string[] = [];
  for (let node: Element = element; node !== host; ) {
    const parent = node.parentElement;
    if (!parent) return null;
    steps.unshift(`:nth-child(${Array.prototype.indexOf.call(parent.children, node) + 1})`);
    node = parent;
  }
  return `${root} > ${steps.join(" > ")}`;
}

/** The rules that widen one board's widgets so no cell is left empty. */
function rulesFor(board: HTMLElement, host: Element, root: string) {
  const cols = columnsOf(board);
  if (!cols) return "";
  const items = gridItems(board);
  const sizes = items.map((item) => {
    const style = getComputedStyle(item);
    const w = span(style.gridColumnStart, style.gridColumnEnd),
      h = span(style.gridRowStart, style.gridRowEnd);
    return w && h ? { w, h } : null;
  });
  // A board that places items on explicit lines has been composed by hand.
  if (sizes.some((size) => !size)) return "";
  const spans = fillSpans(sizes as { w: number; h: number }[], cols);
  return items
    .map((item, index) => {
      if (spans[index] === Math.min(sizes[index]!.w, cols)) return "";
      const selector = pathTo(item, host, root);
      return selector ? `${selector}{grid-column:span ${spans[index]} / span ${spans[index]}}` : "";
    })
    .join("");
}

/**
 * Keeps every board under `root` free of empty cells, whatever widgets a page
 * renders and however wide it is. One instance serves the whole shell.
 *
 * It never touches a widget's element. The spans live in one stylesheet of its
 * own, addressed by position (`#explorer-main > :nth-child(2) > …`), because a
 * page can hydrate after this has run: an attribute or inline style written to
 * markup React has not adopted yet is a hydration mismatch. The stylesheet is
 * rebuilt when a board's widgets change, when anything around a board is added
 * or removed (positions shift), and when a board's column count changes. Both
 * observers report before the browser paints, so a board is never shown
 * unfilled.
 */
export function BentoFill({ root = "#explorer-main" }: { root?: string }) {
  useLayoutEffect(() => {
    const host = document.querySelector(root);
    if (!host) return;
    const sheet = document.createElement("style");
    sheet.dataset.bentoFill = "";
    document.head.append(sheet);
    const columns = new Map<HTMLElement, number>();

    const rebuild = () => {
      const boards = [...host.querySelectorAll<HTMLElement>(".bento")];
      // Declared spans are read with the fill switched off.
      if (sheet.sheet) sheet.sheet.disabled = true;
      const css = boards.map((board) => rulesFor(board, host, root)).join("");
      if (sheet.textContent !== css) sheet.textContent = css;
      else if (sheet.sheet) sheet.sheet.disabled = false;
      for (const board of [...columns.keys()]) {
        if (boards.includes(board)) continue;
        columns.delete(board);
        resize.unobserve(board);
      }
      for (const board of boards) {
        if (!columns.has(board)) resize.observe(board);
        columns.set(board, columnsOf(board));
      }
    };

    const resize = new ResizeObserver((entries) => {
      if (entries.some(({ target }) => columnsOf(target as HTMLElement) !== columns.get(target as HTMLElement))) rebuild();
    });

    const holdsBoard = (node: Node) => node instanceof Element && (node.matches(".bento") || node.querySelector(".bento") !== null);
    const mutation = new MutationObserver((records) => {
      for (const { target, addedNodes, removedNodes } of records) {
        if (!(target instanceof Element)) continue;
        const board = target.closest(".bento");
        // Inside a widget: its own business, and on a live page most records.
        // A board's own children, or a `display: contents` group in it, are not.
        if (board && board !== target && !(target.parentElement === board && getComputedStyle(target).display === "contents")) continue;
        // Outside any board, only a change to a board or to its surroundings matters.
        if (!board && !holdsBoard(target) && ![...addedNodes, ...removedNodes].some(holdsBoard)) continue;
        rebuild();
        return;
      }
    });

    rebuild();
    mutation.observe(host, { childList: true, subtree: true });
    return () => {
      mutation.disconnect();
      resize.disconnect();
      sheet.remove();
    };
  }, [root]);
  return null;
}
