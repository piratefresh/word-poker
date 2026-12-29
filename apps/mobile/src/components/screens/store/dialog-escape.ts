/** Something above the Store that takes keys first: checkout or settings, or the account menu. */
export function popupOpen(root: ParentNode): boolean {
  // The account menu is a native popover. A browser without them rejects the selector.
  const popovers = typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype;
  return root.querySelector(popovers ? '[aria-modal="true"], :popover-open' : '[aria-modal="true"]') !== null;
}

/** Closes the Store on an Escape that no popup above it wants, wherever the focus is. */
export function closeOnEscape(event: KeyboardEvent, root: ParentNode, onClose: () => void): void {
  if (event.key !== "Escape" || event.defaultPrevented || popupOpen(root)) return;
  event.preventDefault();
  onClose();
}
