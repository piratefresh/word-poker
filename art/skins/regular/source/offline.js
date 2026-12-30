(() => {
  // Local equivalents of the session and asset routes in practice.mjs.
  globalThis.__EXPO_ROUTER_HYDRATE__ = true;
  const { assets } = parent.gameResources;
  const base = (globalThis.practiceAddress = new URL(
    "http://127.0.0.1:8137/offline?seed=262&hold=120000&carry=1",
  ));
  const key = (raw) => {
    try {
      const p = decodeURIComponent(new URL(String(raw), base).pathname).replace(/^\/[a-z]:\//i, "/");
      const m = /\/(rive(?:_fallback)?\.wasm)$/.exec(p);
      return m ? "/" + m[1] : p;
    } catch {
      return raw;
    }
  };
  function mapped(v) {
    return assets.get(key(v)) || v;
  }
  globalThis.resolveGameAsset = mapped;
  if (navigator.vibrate) {
    const buzz = navigator.vibrate.bind(navigator);
    navigator.vibrate = (pattern) => (navigator.userActivation?.hasBeenActive ? buzz(pattern) : false);
  }
  const user = {
    id: "practice",
    name: "Hero",
    email: "player@example.invalid",
    emailVerified: true,
    isAnonymous: true,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
  const webFetch = window.fetch.bind(window);
  window.fetch = async function (req, options) {
    const raw = String(req.url || req);
    if (/^(blob:|data:)/.test(raw)) return webFetch(req, options);
    const p = key(raw);
    if (p.startsWith("/api/")) {
      const mock = p.endsWith("/get-session")
        ? {
            user,
            session: {
              id: "practice",
              userId: user.id,
              token: "demo",
              createdAt: "2026-01-01T00:00:00Z",
              expiresAt: "2035-01-01T00:00:00Z",
            },
          }
        : p.endsWith("/wallet")
          ? { coins: 1000, welcomed: true }
          : p.endsWith("/presence")
            ? { invites: [], friends: [], emailVerified: true }
            : {};
      return Response.json(mock);
    }
    if (assets.has(p)) return webFetch(assets.get(p));
    console.warn("not in archive", p);
    return new Response(null, { status: 404 });
  };
  // Metro inserts asynchronous chunks as script.src. Reuse the
  // blob for the already bundled dictionary and canvas modules.
  const src = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
  Object.defineProperty(HTMLScriptElement.prototype, "src", {
    ...src,
    set(value) {
      src.set.call(this, mapped(value));
    },
  });
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    this.muted = parent.gameResources.mute;
    if (this.muted) return Promise.resolve();
    return play.apply(this, args).catch((error) => {
      // Audio codecs and autoplay can be unavailable in an offline webview.
      if (!["NotSupportedError", "NotAllowedError", "AbortError"].includes(error.name)) throw error;
    });
  };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...args) {
    return open.call(this, method, mapped(url), ...args);
  };
  // In the app this arrow goes back to the lobby. The standalone archive
  // ends at the edge of the practice room and never navigates into the shop.
  function exit(event) {
    if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
    if (
      !event.target?.closest?.(
        '[data-testid="hud-leave-button"],[data-testid="results-back"],[data-testid="results-main-menu"]',
      )
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    parent.gameResources.leave();
  }
  window.addEventListener("click", exit, true);
  window.addEventListener("keydown", exit, true);
  for (const fn of ["pushState", "replaceState"]) {
    const original = history[fn].bind(history);
    history[fn] = (state, title, url) => {
      if (url === "/" || url === "/index") parent.gameResources.leave();
      return original(state, title);
    };
  }
  window.addEventListener("securitypolicyviolation", (e) =>
    console.warn("blocked", e.blockedURI.slice(0, 140)),
  );
})();
