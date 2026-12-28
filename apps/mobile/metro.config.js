const path = require("node:path");
const { getPostHogExpoConfig } = require("posthog-react-native/metro");

// Expo's default config plus debug-ID injection, so PostHog can match uploaded source maps.
const config = getPostHogExpoConfig(__dirname);
const defaultResolveRequest = config.resolver.resolveRequest;

// Rive files are bundled as local assets by `useRiveFile(require(...))`, and Home's 3D street
// by `useLoader(GLTFLoader, ...)`.
for (const ext of ["riv", "glb"]) {
  if (!config.resolver.assetExts.includes(ext)) config.resolver.assetExts.push(ext);
}

// @colyseus/sdk imports the Node `ws` package even when React Native's native
// WebSocket implementation is the one that will be used at runtime.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "ws") {
    return {
      filePath: path.resolve(__dirname, "src/lib/network/ws-shim.ts"),
      type: "sourceFile",
    };
  }

  // Fiber's native build `require`s three, whose CommonJS file needs Node's `process.emitWarning`
  // and would be a second copy beside the one GLTFLoader imports. Everyone gets the ES module.
  if (moduleName === "three") context = { ...context, isESMImport: true };

  // Phones draw with WebGPU, so there "three" is its WebGPU build, and fiber is the browser build:
  // the native one is tied to expo-gl.
  if (platform !== "web") {
    if (moduleName === "three") moduleName = "three/webgpu";
    if (moduleName === "@react-three/fiber") context = { ...context, mainFields: ["module"] };
  }

  return defaultResolveRequest
    ? defaultResolveRequest(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};

// Dev only: `API_PROXY=https://<host>` forwards /api/* to a hosted backend, so the web build talks
// to it same-origin (no CORS, first-party session cookie). Leave EXPO_PUBLIC_AUTH_URL unset with it.
const apiProxy = process.env.EXPO_PUBLIC_LOCAL_API === "1" ? undefined : process.env.API_PROXY;
config.server.enhanceMiddleware = (metroMiddleware) => async (req, res, next) => {
  if (!apiProxy || !req.url.startsWith("/api/")) return metroMiddleware(req, res, next);
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const headers = { ...req.headers, origin: apiProxy }; // Better Auth checks Origin against its trusted list
    for (const name of ["host", "connection", "content-length", "accept-encoding"]) delete headers[name];
    const upstream = await fetch(apiProxy + req.url, {
      method: req.method,
      headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
      redirect: "manual",
    });
    res.statusCode = upstream.status;
    upstream.headers.forEach((value, name) => {
      if (!["set-cookie", "content-encoding", "content-length"].includes(name)) res.setHeader(name, value);
    });
    const cookies = upstream.headers.getSetCookie();
    if (cookies.length) res.setHeader("set-cookie", cookies);
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    next(error);
  }
};

module.exports = config;
