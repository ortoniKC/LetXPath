import { InjectedScript } from "./injected/injectedScript";

const engineCache = new WeakMap<Document, InjectedScript>();

/**
 * Returns a cached Playwright InjectedScript instance bound to the given Document's Window.
 */
export function getInjectedScript(doc: Document): InjectedScript {
  const cached = engineCache.get(doc);
  if (cached) return cached;

  const win = (doc.defaultView || window) as Window & typeof globalThis;
  const injected = new InjectedScript(win, {
    isUnderTest: false,
    sdkLanguage: "javascript",
    frameSeq: 0,
    testIdAttributeName: "data-testid",
    stableRafCount: 1,
    browserName: "chromium",
    customEngines: [],
  });
  engineCache.set(doc, injected);
  return injected;
}
