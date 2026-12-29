import { closeOnEscape } from "./dialog-escape";

const press = (key: string, popup = false, defaultPrevented = false) => {
  const onClose = jest.fn();
  // Focus is on the wallet, outside the dialog.
  const event = { key, defaultPrevented, preventDefault: jest.fn(), target: {} } as unknown as KeyboardEvent;
  const root = { querySelector: () => (popup ? {} : null) } as unknown as ParentNode;
  closeOnEscape(event, root, onClose);
  return onClose;
};

test("Escape closes the Store from the wallet or the rack, but never through a popup", () => {
  expect(press("Escape")).toHaveBeenCalledTimes(1);
  expect(press("Escape", true)).not.toHaveBeenCalled();
  expect(press("Escape", false, true)).not.toHaveBeenCalled();
  expect(press("Enter")).not.toHaveBeenCalled();
});
