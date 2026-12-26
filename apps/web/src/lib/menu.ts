import type { KeyboardEvent } from "react";

function menuItems(menu: HTMLElement): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
}

/** Use as the menu's ref: an opened menu takes the focus. */
export function focusFirstItem(menu: HTMLElement | null): void {
  if (menu) menuItems(menu)[0]?.focus({ preventScroll: true });
}

/** close must focus the trigger, so that Tab goes on from there. Escape is handled by each menu. */
export function onMenuKeyDown(event: KeyboardEvent<HTMLElement>, close: () => void): void {
  if (event.key === "Tab") {
    close();
    return;
  }
  const items = menuItems(event.currentTarget);
  const current = items.indexOf(document.activeElement as HTMLElement);
  let next: number;
  if (event.key === "ArrowDown") next = (current + 1) % items.length;
  else if (event.key === "ArrowUp") next = current > 0 ? current - 1 : items.length - 1;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = items.length - 1;
  else return;
  event.preventDefault();
  items[next]?.focus();
}

/** For a row of tabs: the arrows choose the next one, and Tab leaves the row. */
export function onTabKeyDown(event: KeyboardEvent<HTMLElement>): void {
  const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
  const current = tabs.indexOf(document.activeElement as HTMLElement);
  const next = { ArrowRight: (current + 1) % tabs.length, ArrowLeft: (current || tabs.length) - 1, Home: 0, End: tabs.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}
