import type { ReactNode } from "react";

/**
 * aria-hidden alone leaves a covered page's buttons in the keyboard tab order. A flex column, as a
 * native view is, so a `flex: 1` child fills it instead of shrinking to its content.
 */
export function PageInteraction({ active, children }: { active: boolean; children: ReactNode }) {
  return <div inert={!active} style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}>{children}</div>;
}
