import type { InjectedScript } from "./injectedScript";
import type { ParsedSelector } from "../isomorphic/selectorParser";
import type { Point, Rect } from "./protocolStructs";

// Minimal no-op Highlight stub so InjectedScript compiles without bundling Playwright's overlay CSS.
export class Highlight {
  constructor(_injectedScript: InjectedScript) {}
  install() {}
  uninstall() {}
  setElementHighlights(_highlights: { selector: ParsedSelector; cssStyle?: string }[]) {}
  clearHighlight() {}
  showActionPoint(_x: number, _y: number) {}
  hideActionPoint() {}
  showScreencastHighlight(_box: Rect, _style: string, _fadeDuration?: number) {}
  hideScreencastDecorations() {}
  moveActionCursor(_x: number, _y: number) {}
  showScreencastPoint(_point: Point) {}
  showActionTitle(_title: string) {}
  hideActionTitle() {}
  hideActionCursor() {}
  restoreActionCursor(_x: number, _y: number) {}
  addUserOverlay(_id: string, _el: HTMLElement) {}
  getUserOverlay(_id: string): HTMLElement | undefined {
    return undefined;
  }
  removeUserOverlay(_id: string) {}
  setUserOverlaysVisible(_visible: boolean) {}
  updateHighlight(_selectors: { selector: ParsedSelector; color: string; tooltipText?: string }[]) {}
  maskElements(_elements: Element[], _color: string) {}
  addMaskedElements(_elements: Element[], _color: string) {}
  isInstalled() {
    return false;
  }
  runBeforeAction(_point?: Point) {}
}
