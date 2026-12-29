import type { Cabinet } from "./store-frame";

/** Seconds from opening the Store until the glass meets the shop. */
export const ALIGNED = 2.195;

export type StorePhase = "still" | "arriving" | "landed" | "live";

export interface ClubView {
  cabinet: Cabinet;
  startedAt?: number;
  /** Keep the street behind the still until the short entry fade is opaque. */
  fadeUntil: number;
  drawn: () => void;
}

type Draw = (view: ClubView | null) => void;
type Show = (phase: StorePhase) => void;

/** The active Store tab owns input. Home owns the one renderer, which may arrive or disappear at any time. */
export function createStoreStage() {
  let draw: Draw | undefined;
  let shop: { cabinet: Cabinet; show: Show; fadeUntil: number } | undefined;
  let view: ClubView | null = null;
  let visited = false;

  function present(startedAt?: number) {
    const current = shop;
    if (!current || !draw) return;
    const next: ClubView = {
      cabinet: current.cabinet,
      fadeUntil: current.fadeUntil,
      startedAt,
      drawn() {
        if (view !== next) return;
        view = null;
        current.show(startedAt === undefined ? "live" : "landed");
      },
    };
    view = next;
    draw(view);
  }

  return {
    connect(render: Draw) {
      draw = render;
      present();
      return () => {
        if (draw !== render) return;
        draw = undefined;
        view = null;
        shop?.show("still");
      };
    },
    // Both entry points mount the same active tab. Loading assets never consumes or initiates a visit.
    open(cabinet: Cabinet | undefined, show: Show, now: number, fadeUntil = 0) {
      const start = !visited && cabinet && draw ? now : undefined;
      visited = true;
      const current = cabinet ? { cabinet, show, fadeUntil: start === undefined ? fadeUntil : 0 } : undefined;
      shop = current;
      show(start === undefined ? "still" : "arriving");
      present(start);
      return () => {
        if (shop !== current) return;
        shop = undefined;
        view = null;
        draw?.(null);
      };
    },
    skip() {
      if (view?.startedAt === undefined) return;
      shop?.show("still");
      present();
    },
  };
}

export const storeStage = createStoreStage();
