import { asLocator } from "./playwright/isomorphic/locatorGenerators";
import {
  getByAltTextSelector,
  getByLabelSelector,
  getByPlaceholderSelector,
  getByRoleSelector,
  getByTestIdSelector,
  getByTextSelector,
  getByTitleSelector,
} from "./playwright/isomorphic/locatorUtils";
import { normalizeWhiteSpace } from "./playwright/isomorphic/stringUtils";
import { getInjectedScript } from "./playwright/injectedEngine";
import { beginDOMCaches, endDOMCaches } from "./playwright/injected/domUtils";
import {
  beginAriaCaches,
  endAriaCaches,
  getAriaRole,
  getElementAccessibleNameText,
} from "./playwright/injected/roleUtils";
import {
  elementText,
  getElementLabels,
  type ElementText,
} from "./playwright/injected/selectorUtils";

export type PlaywrightLocatorRow = [number, string, string, string, string, string];

const NON_TESTID_PRIORITY_KEYS = new Set([
  "id",
  "class",
  "name",
  "contains",
  "xpath",
  "role",
  "label",
  "placeholder",
  "alt",
  "title",
  "playwright",
]);

const DEFAULT_TEST_ID_ATTRS = ["data-testid", "data-test-id", "data-test", "testid"];

export function buildPlaywrightLocators(
  element: HTMLElement,
  xpathData: [number, string, string][],
  cssData: [number, string, string][],
  priorityList?: string[],
): PlaywrightLocatorRow[] {
  const list: PlaywrightLocatorRow[] = [];
  const seenJsLocators = new Set<string>();
  const doc = element.ownerDocument;
  const injected = getInjectedScript(doc);

  const getPriority = (keyOrAttr: string, defaultVal: number): number => {
    if (!priorityList || priorityList.length === 0) return defaultVal;
    const idx = priorityList.indexOf(keyOrAttr);
    if (idx !== -1) {
      return idx + 1;
    }
    return priorityList.length + defaultVal;
  };

  const addLocator = (priority: number, label: string, selector: string) => {
    const jsVal = asLocator("javascript", selector);
    if (seenJsLocators.has(jsVal)) return;
    seenJsLocators.add(jsVal);
    const pyVal = asLocator("python", selector);
    const javaVal = asLocator("java", selector);
    const csVal = asLocator("csharp", selector);
    list.push([priority, label, jsVal, pyVal, javaVal, csVal]);
  };

  const queryMatches = (selector: string): Element[] => {
    try {
      const parsed = injected.parseSelector(selector);
      return injected.querySelectorAll(parsed, doc);
    } catch {
      return [];
    }
  };

  const resolveUniqueOrNth = (
    baseSelector: string,
    exactSelector?: string,
  ): { selector: string; isIndexed: boolean; isExact: boolean } | null => {
    const matches = queryMatches(baseSelector);
    if (matches.length === 1 && matches[0] === element) {
      return { selector: baseSelector, isIndexed: false, isExact: false };
    }

    if (exactSelector) {
      const exactMatches = queryMatches(exactSelector);
      if (exactMatches.length === 1 && exactMatches[0] === element) {
        return { selector: exactSelector, isIndexed: false, isExact: true };
      }
      if (exactMatches.length > 1) {
        const idx = exactMatches.indexOf(element);
        if (idx !== -1) {
          return { selector: `${exactSelector} >> nth=${idx}`, isIndexed: true, isExact: true };
        }
      }
    }

    if (matches.length > 1) {
      const idx = matches.indexOf(element);
      if (idx !== -1) {
        return { selector: `${baseSelector} >> nth=${idx}`, isIndexed: true, isExact: false };
      }
    }

    return null;
  };

  const customTestIdAttrs =
    priorityList && priorityList.length > 0
      ? priorityList.filter((attr) => !NON_TESTID_PRIORITY_KEYS.has(attr))
      : [];
  const testIdAttrs = customTestIdAttrs.length > 0 ? customTestIdAttrs : DEFAULT_TEST_ID_ATTRS;

  injected._evaluator.begin();
  beginAriaCaches();
  beginDOMCaches();
  try {
    const textCache = new Map<Element | ShadowRoot, ElementText>();

    // 1. page.getByTestId (via Playwright's getByTestIdSelector + InjectedScript)
    for (const attr of testIdAttrs) {
      const testId = element.getAttribute(attr);
      if (testId) {
        const baseSelector = getByTestIdSelector(attr, testId);
        const resolved = resolveUniqueOrNth(baseSelector);
        if (resolved) {
          const basePriority = getPriority(attr, 1);
          addLocator(
            resolved.isIndexed ? basePriority + 0.5 : basePriority,
            resolved.isIndexed ? `getByTestId ('${attr}') [index]` : `getByTestId ('${attr}')`,
            resolved.selector,
          );
        }
        break;
      }
    }

    // 2. page.getByRole (via Playwright's getAriaRole + getElementAccessibleNameText + InjectedScript)
    const role = getAriaRole(element);
    if (role) {
      const name = getElementAccessibleNameText(element, false);
      const basePriority = getPriority("role", 2);
      if (!name) {
        const resolved = resolveUniqueOrNth(getByRoleSelector(role));
        if (resolved) {
          addLocator(
            resolved.isIndexed ? basePriority + 0.5 : basePriority,
            resolved.isIndexed ? `getByRole ('${role}') [index]` : `getByRole ('${role}')`,
            resolved.selector,
          );
        }
      } else {
        const resolved = resolveUniqueOrNth(
          getByRoleSelector(role, { name, exact: false }),
          getByRoleSelector(role, { name, exact: true }),
        );
        if (resolved) {
          const suffix = resolved.isExact
            ? resolved.isIndexed
              ? " [exact index]"
              : " [exact]"
            : resolved.isIndexed
              ? " [index]"
              : "";
          addLocator(
            resolved.isIndexed ? basePriority + 0.5 : basePriority,
            `getByRole ('${role}')${suffix}`,
            resolved.selector,
          );
        }
      }
    }

    // 3. page.getByLabel (via Playwright's getElementLabels + getByLabelSelector + InjectedScript)
    const labels = getElementLabels(textCache, element);
    if (labels.length > 0) {
      const labelText = normalizeWhiteSpace(labels[0].full);
      if (labelText) {
        const basePriority = getPriority("label", 3);
        const resolved = resolveUniqueOrNth(
          getByLabelSelector(labelText, { exact: false }),
          getByLabelSelector(labelText, { exact: true }),
        );
        if (resolved) {
          const suffix = resolved.isExact
            ? resolved.isIndexed
              ? " [exact index]"
              : " [exact]"
            : resolved.isIndexed
              ? " [index]"
              : "";
          addLocator(
            resolved.isIndexed ? basePriority + 0.5 : basePriority,
            `getByLabel${suffix}`,
            resolved.selector,
          );
        }
      }
    }

    // 4. page.getByPlaceholder (via Playwright's getByPlaceholderSelector + InjectedScript)
    const placeholder = element.getAttribute("placeholder");
    if (placeholder) {
      const basePriority = getPriority("placeholder", 4);
      const resolved = resolveUniqueOrNth(
        getByPlaceholderSelector(placeholder, { exact: false }),
        getByPlaceholderSelector(placeholder, { exact: true }),
      );
      if (resolved) {
        addLocator(
          resolved.isIndexed ? basePriority + 0.5 : basePriority,
          resolved.isIndexed ? "getByPlaceholder [index]" : "getByPlaceholder",
          resolved.selector,
        );
      }
    }

    // 5. page.getByText (via Playwright's elementText + getByTextSelector + InjectedScript)
    const text = normalizeWhiteSpace(elementText(textCache, element).full);
    if (text && text.length >= 1 && text.length < 80) {
      const basePriority = getPriority("contains", 5);
      const resolved = resolveUniqueOrNth(
        getByTextSelector(text, { exact: false }),
        getByTextSelector(text, { exact: true }),
      );
      if (resolved) {
        const suffix = resolved.isExact
          ? resolved.isIndexed
            ? " [exact index]"
            : " [exact]"
          : resolved.isIndexed
            ? " [index]"
            : "";
        addLocator(
          resolved.isIndexed ? basePriority + 0.5 : basePriority,
          `getByText${suffix}`,
          resolved.selector,
        );
      }
    }

    // 6. page.getByAltText (via Playwright's getByAltTextSelector + InjectedScript)
    const alt = element.getAttribute("alt");
    if (alt) {
      const basePriority = getPriority("alt", 6);
      const resolved = resolveUniqueOrNth(
        getByAltTextSelector(alt, { exact: false }),
        getByAltTextSelector(alt, { exact: true }),
      );
      if (resolved) {
        addLocator(
          resolved.isIndexed ? basePriority + 0.5 : basePriority,
          resolved.isIndexed ? "getByAltText [index]" : "getByAltText",
          resolved.selector,
        );
      }
    }

    // 7. page.getByTitle (via Playwright's getByTitleSelector + InjectedScript)
    const title = element.getAttribute("title");
    if (title) {
      const basePriority = getPriority("title", 7);
      const resolved = resolveUniqueOrNth(
        getByTitleSelector(title, { exact: false }),
        getByTitleSelector(title, { exact: true }),
      );
      if (resolved) {
        addLocator(
          resolved.isIndexed ? basePriority + 0.5 : basePriority,
          resolved.isIndexed ? "getByTitle [index]" : "getByTitle",
          resolved.selector,
        );
      }
    }

    // 8. Playwright native generateSelector (captures chained/smart locators if distinct)
    try {
      const generated = injected.generateSelector(element, {
        testIdAttributeName: testIdAttrs.join(","),
      });
      if (generated.selector) {
        addLocator(getPriority("playwright", 7.5), "Playwright (Auto)", generated.selector);
      }
    } catch {
      // Ignore if generateSelector cannot produce a selector for a detached/unsupported node
    }
  } finally {
    endDOMCaches();
    endAriaCaches();
    injected._evaluator.end();
  }

  // 9. Fallback locator ID, CSS and XPath
  const id = element.getAttribute("id");
  if (id) {
    addLocator(getPriority("id", 8), "locator (ID)", `#${CSS.escape(id)}`);
  }

  if (cssData && cssData.length > 0) {
    const cssVal = cssData[0][2];
    addLocator(getPriority("xpath", 9), "locator (CSS)", `css=${cssVal}`);
  }

  if (xpathData && xpathData.length > 0) {
    const validXPaths = xpathData
      .filter((entry) => {
        const val = entry?.[2]?.trim();
        return Boolean(val && (val.startsWith("/") || val.startsWith("(") || val.startsWith("..")));
      })
      .sort((a, b) => a[0] - b[0]);

    let xpathVal = validXPaths[0]?.[2]?.trim();
    if (!xpathVal && id) {
      const tag = element.tagName.toLowerCase();
      const quotedId = id.includes("'") ? `"${id}"` : `'${id}'`;
      xpathVal = `//${tag}[@id=${quotedId}]`;
    }

    if (xpathVal) {
      addLocator(getPriority("xpath", 10), "locator (XPath)", `xpath=${xpathVal}`);
    }
  }

  // Sort by priority (lowest number first)
  list.sort((a, b) => a[0] - b[0]);
  return list;
}
