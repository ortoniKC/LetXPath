import type { Language } from "./playwright/isomorphic/locatorGenerators";
import { locatorOrSelectorAsSelector } from "./playwright/isomorphic/locatorParser";
import { parseSelector, type ParsedSelector, type ParsedSelectorPart } from "./playwright/isomorphic/selectorParser";
import { getInjectedScript } from "./playwright/injectedEngine";

const DEFAULT_TEST_ID_ATTRS = "data-testid,data-test-id,data-test,testid";
const SUPPORTED_LANGUAGES: Language[] = ["javascript", "python", "java", "csharp"];

function toPlaywrightSelector(locatorStr: string, testIdAttributeName: string): string {
  let trimmed = locatorStr.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("await ")) {
    trimmed = trimmed.slice(6).trim();
  }
  if (trimmed.startsWith("page.")) {
    trimmed = trimmed.slice(5).trim();
  }

  for (const lang of SUPPORTED_LANGUAGES) {
    const selector = locatorOrSelectorAsSelector(lang, trimmed, testIdAttributeName);
    if (selector) {
      return selector;
    }
  }

  return "";
}

function splitByFrameBoundaries(parts: ParsedSelectorPart[]): ParsedSelectorPart[][] {
  const segments: ParsedSelectorPart[][] = [[]];
  for (const part of parts) {
    if (part.name === "internal:control" && part.body === "enter-frame") {
      segments.push([]);
    } else {
      segments[segments.length - 1].push(part);
    }
  }
  return segments;
}

function evaluateSegment(parts: ParsedSelectorPart[], doc: Document): HTMLElement[] {
  if (parts.length === 0) return [];
  const injected = getInjectedScript(doc);
  const subSelector: ParsedSelector = { parts, capture: undefined };
  return injected.querySelectorAll(subSelector, doc) as HTMLElement[];
}

export function evaluatePlaywrightLocator(
  locatorStr: string,
  doc: Document,
  testIdAttributeName: string = DEFAULT_TEST_ID_ATTRS,
): HTMLElement[] {
  const selector = toPlaywrightSelector(locatorStr, testIdAttributeName);
  if (!selector) return [];

  let parsed: ParsedSelector;
  try {
    parsed = parseSelector(selector);
  } catch {
    return [];
  }

  const segments = splitByFrameBoundaries(parsed.parts);
  let currentDocs: Document[] = [doc];

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const isLastSegment = i === segments.length - 1;
    const matchedInSegment: HTMLElement[] = [];

    for (const currentDoc of currentDocs) {
      try {
        matchedInSegment.push(...evaluateSegment(segment, currentDoc));
      } catch {
        // Ignore evaluation errors in individual frames
      }
    }

    if (isLastSegment) {
      return matchedInSegment;
    }

    const nextDocs: Document[] = [];
    for (const el of matchedInSegment) {
      if (el instanceof HTMLIFrameElement || el.tagName === "IFRAME") {
        const iframe = el as HTMLIFrameElement;
        if (iframe.contentDocument) {
          nextDocs.push(iframe.contentDocument);
        }
      }
    }
    if (nextDocs.length === 0) {
      return [];
    }
    currentDocs = nextDocs;
  }

  return [];
}
