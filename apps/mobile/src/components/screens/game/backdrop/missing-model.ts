/**
 * Fiber reports rejected loads as uncaught errors, even inside a React boundary. A missing backdrop
 * is a supported state, so a failed load resolves to `null` and the still stays on screen.
 */
export function missingModel(onLoad: (model: null) => void) {
  return (error: unknown) => {
    console.warn("Using the backdrop artwork because its model could not load.", error);
    onLoad(null);
  };
}
