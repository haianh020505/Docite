import { useEffect, useRef, type RefObject } from "react";

/** When the control in use leaves the page with its row, the focus goes to the list (tabIndex -1) and not to the top of the page. */
export function useKeepFocus(list: RefObject<HTMLElement | null>): void {
  const inList = useRef(false);

  useEffect(() => {
    // A dialog that a row opened still belongs to that row.
    const follow = ({ target }: FocusEvent) => {
      if (!(target as Element).closest("dialog")) inList.current = Boolean(list.current?.contains(target as Node));
    };
    // A click beside the list leaves it. A removed control is gone from the page and does not count as leaving.
    const leave = ({ target, relatedTarget }: FocusEvent) => {
      if (relatedTarget || (target as Element).closest("dialog")) return;
      setTimeout(() => { if ((target as Element).isConnected && document.activeElement === document.body) inList.current = false; });
    };
    document.addEventListener("focusin", follow);
    document.addEventListener("focusout", leave);
    return () => {
      document.removeEventListener("focusin", follow);
      document.removeEventListener("focusout", leave);
    };
  }, [list]);

  // After every render: only a render removes a row.
  useEffect(() => {
    const lost = document.activeElement === document.body || document.activeElement?.closest("dialog:not([open])"); // a dialog that just closed
    if (inList.current && lost) list.current?.focus({ preventScroll: true });
  });
}

/** A button that is disabled while its request runs loses the focus. It gets it back when it is enabled, unless the user went on. */
export function useFocusAfterBusy(): void {
  useEffect(() => {
    let last: Element | null = null;
    const follow = ({ target }: Event) => { last = target as Element; };
    const observer = new MutationObserver((changes) => {
      if (document.activeElement === document.body && changes.some(({ target }) => target === last && !(target as HTMLButtonElement).disabled)) (last as HTMLElement).focus({ preventScroll: true });
    });
    document.addEventListener("focusin", follow);
    document.addEventListener("pointerdown", follow); // a click on empty space is going on, too
    observer.observe(document.body, { subtree: true, attributeFilter: ["disabled"] });
    return () => {
      document.removeEventListener("focusin", follow);
      document.removeEventListener("pointerdown", follow);
      observer.disconnect();
    };
  }, []);
}
