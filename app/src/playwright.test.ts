// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { buildPlaywrightLocators } from "./playwrightLocators";
import { evaluatePlaywrightLocator } from "./playwrightEvaluator";

function mockVisibleLayout() {
  if (!Element.prototype.checkVisibility) {
    Element.prototype.checkVisibility = function (this: Element) {
      if (this instanceof HTMLElement) {
        return this.style.display !== "none" && !this.hidden;
      }
      return true;
    };
  }
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.style.display === "none" || this.hidden) {
      return {
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        toJSON: () => ({}),
      };
    }
    return {
      x: 0,
      y: 0,
      width: 120,
      height: 32,
      top: 0,
      right: 120,
      bottom: 32,
      left: 0,
      toJSON: () => ({}),
    };
  });
}

describe("Playwright InjectedScript Integration", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    mockVisibleLayout();
  });

  describe("buildPlaywrightLocators", () => {
    it("generates testId, role, text, and fallback locators in all languages", () => {
      document.body.innerHTML = `
        <main>
          <button id="submit-btn" data-testid="submit-order" title="Submit your order">Place Order</button>
        </main>
      `;
      const btn = document.getElementById("submit-btn")!;
      const rows = buildPlaywrightLocators(
        btn,
        [[1, "id", "//button[@id='submit-btn']"]],
        [[1, "id", "#submit-btn"]],
      );

      const jsLocators = rows.map((r) => r[2]);
      expect(jsLocators).toContain("getByTestId('submit-order')");
      expect(jsLocators).toContain("getByRole('button', { name: 'Place Order' })");
      expect(jsLocators).toContain("getByText('Place Order')");
      expect(jsLocators).toContain("getByTitle('Submit your order')");
      expect(jsLocators).toContain("locator('#submit-btn')");
      expect(jsLocators).toContain("locator('//button[@id=\\'submit-btn\\']')");

      const roleRow = rows.find((r) => r[2].includes("getByRole"))!;
      expect(roleRow[3]).toBe('get_by_role("button", name="Place Order")');
      expect(roleRow[4]).toContain("getByRole(AriaRole.BUTTON");
      expect(roleRow[5]).toContain("GetByRole(AriaRole.Button");
    });

    it("uses label, placeholder, and accessible name for form inputs", () => {
      document.body.innerHTML = `
        <form>
          <label for="email-input">Work Email</label>
          <input id="email-input" type="email" placeholder="you@company.com" />
        </form>
      `;
      const input = document.getElementById("email-input")!;
      const rows = buildPlaywrightLocators(input, [], []);
      const jsLocators = rows.map((r) => r[2]);

      expect(jsLocators).toContain("getByRole('textbox', { name: 'Work Email' })");
      expect(jsLocators).toContain("getByLabel('Work Email')");
      expect(jsLocators).toContain("getByPlaceholder('you@company.com')");
    });

    it("ignores raw non-XPath entries (like Unique ID) in xpathData and produces a valid XPath", () => {
      document.body.innerHTML = `
        <label for="fullName">Enter your full Name</label>
        <input id="fullName" type="text" placeholder="Enter first & last name" />
      `;
      const input = document.getElementById("fullName")!;
      const rows = buildPlaywrightLocators(
        input,
        [[1, "Unique ID", "fullName"]],
        [[1, "Unique ID", "#fullName"]],
      );
      const xpathRow = rows.find((r) => r[1] === "locator (XPath)")!;
      expect(xpathRow[2]).toBe("locator('//input[@id=\\'fullName\\']')");
      expect(evaluatePlaywrightLocator(xpathRow[2], document)).toEqual([input]);
    });

    it("handles exact disambiguation and nth indexing when multiple elements match", () => {
      document.body.innerHTML = `
        <div>
          <button>Save</button>
          <button>Save Draft</button>
          <button>Save</button>
        </div>
      `;
      const buttons = document.querySelectorAll("button");
      const rows = buildPlaywrightLocators(buttons[2], [], []);
      const jsLocators = rows.map((r) => r[2]);

      expect(jsLocators).toContain("getByRole('button', { name: 'Save', exact: true }).nth(1)");
      expect(jsLocators).toContain("getByText('Save', { exact: true }).nth(1)");
    });

    it("respects custom priorityList ordering and custom testId attributes", () => {
      document.body.innerHTML = `
        <button data-cy="login-btn" aria-label="Sign in">Sign in</button>
      `;
      const btn = document.querySelector("button")!;
      const rows = buildPlaywrightLocators(btn, [], [], ["role", "data-cy"]);

      expect(rows[0][2]).toBe("getByRole('button', { name: 'Sign in' })");
      expect(rows[1][2]).toBe("getByTestId('login-btn')");
    });

    it("skips aria-hidden elements for role locators per Playwright ARIA rules", () => {
      document.body.innerHTML = `
        <div>
          <button aria-hidden="true">Hidden Icon</button>
          <button>Visible Action</button>
        </div>
      `;
      const visibleBtn = document.querySelectorAll("button")[1];
      const matched = evaluatePlaywrightLocator("page.getByRole('button')", document);
      expect(matched).toEqual([visibleBtn]);
    });
  });

  describe("evaluatePlaywrightLocator", () => {
    it("evaluates getBy* locators, filter, nth, and chained locators via InjectedScript", () => {
      document.body.innerHTML = `
        <section>
          <div class="card">
            <h3>Starter</h3>
            <button>Select</button>
          </div>
          <div class="card">
            <h3>Pro</h3>
            <button>Select</button>
          </div>
        </section>
      `;
      const buttons = Array.from(document.querySelectorAll("button"));

      expect(
        evaluatePlaywrightLocator(
          "page.locator('.card').filter({ hasText: 'Pro' }).getByRole('button', { name: 'Select' })",
          document,
        ),
      ).toEqual([buttons[1]]);

      expect(
        evaluatePlaywrightLocator("getByRole('button', { name: 'Select' }).first()", document),
      ).toEqual([buttons[0]]);

      expect(
        evaluatePlaywrightLocator("await page.getByRole('button', { name: 'Select' }).nth(1)", document),
      ).toEqual([buttons[1]]);
    });

    it("evaluates Python locator syntax as well as JavaScript", () => {
      document.body.innerHTML = `<img alt="Company Logo" src="/logo.png" />`;
      const img = document.querySelector("img")!;
      expect(evaluatePlaywrightLocator('page.get_by_alt_text("Company Logo")', document)).toEqual([
        img,
      ]);
    });

    it("pierces open Shadow DOM", () => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      const shadow = host.attachShadow({ mode: "open" });
      const shadowBtn = document.createElement("button");
      shadowBtn.textContent = "Shadow Save";
      shadow.appendChild(shadowBtn);

      expect(
        evaluatePlaywrightLocator("page.getByRole('button', { name: 'Shadow Save' })", document),
      ).toEqual([shadowBtn]);
    });

    it("traverses same-origin iframes via frameLocator and contentFrame", () => {
      const iframe = document.createElement("iframe");
      iframe.id = "checkout-frame";
      document.body.appendChild(iframe);

      const frameDoc = iframe.contentDocument!;
      frameDoc.body.innerHTML = `<button>Pay Now</button>`;
      const frameBtn = frameDoc.querySelector("button")!;

      expect(
        evaluatePlaywrightLocator(
          "page.frameLocator('#checkout-frame').getByRole('button', { name: 'Pay Now' })",
          document,
        ),
      ).toEqual([frameBtn]);

      expect(
        evaluatePlaywrightLocator(
          "page.locator('#checkout-frame').contentFrame().getByText('Pay Now')",
          document,
        ),
      ).toEqual([frameBtn]);
    });

    it("evaluates XPath locators in Playwright format", () => {
      document.body.innerHTML = `
        <div>
          <button id="first-btn">First</button>
          <button id="second-btn" data-type="submit">Second</button>
        </div>
      `;
      const firstBtn = document.getElementById("first-btn")!;
      const secondBtn = document.getElementById("second-btn")!;

      expect(evaluatePlaywrightLocator("locator('//button[@id=\\'first-btn\\']')", document)).toEqual([
        firstBtn,
      ]);
      expect(
        evaluatePlaywrightLocator("page.locator(\"//button[@data-type='submit']\")", document),
      ).toEqual([secondBtn]);
      expect(evaluatePlaywrightLocator("page.locator('xpath=(//button)[2]')", document)).toEqual([
        secondBtn,
      ]);
      expect(evaluatePlaywrightLocator("page.locator('(//button)[2]')", document)).toEqual([
        secondBtn,
      ]);
    });
  });
});
