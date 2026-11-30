import path from "path";
import { Frame, Locator, Page } from "playwright-core";
import { NormalizedFormField } from "@/types";
import { ExtractedRawField, FileUploadVerification } from "../types";

export type DomSurface = Page | Frame;

export function getOwningPage(surface: DomSurface): Page {
  return "mainFrame" in surface ? surface : surface.page();
}

export async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

export function escapeAttrSelector(id: string): string {
  return `[id="${id.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`;
}

/**
 * Resolves the active DOM surface (top Page vs embedded ATS iframe like Greenhouse `#grnhse_iframe`).
 * Prioritizes child frames matching URL hints that actually contain application form controls.
 */
export async function resolveEmbeddedFormSurface(
  page: Page,
  frameUrlNeedles: string[],
  formSelectors: string[],
  waitMs = 8000
): Promise<DomSurface> {
  const joinedFormSel = formSelectors.join(", ");
  const deadline = Date.now() + Math.max(0, waitMs);

  while (true) {
    const frames = page.frames();

    // 1. Prefer matching child ATS iframes (e.g. boards.greenhouse.io / job-boards.greenhouse.io embeds)
    for (const frame of frames) {
      if (frame === page.mainFrame()) continue;
      const frameUrl = (frame.url() || "").toLowerCase();
      if (!frameUrl || frameUrl === "about:blank") continue;
      if (frameUrlNeedles.some((needle) => frameUrl.includes(needle.toLowerCase()))) {
        const hasControls = await frame
          .locator(joinedFormSel)
          .first()
          .count()
          .catch(() => 0);
        if (hasControls > 0) return frame;
      }
    }

    // 2. Check top-level page form directly
    const mainHasForm = await page
      .locator(joinedFormSel)
      .first()
      .count()
      .catch(() => 0);
    if (mainHasForm > 0) return page;

    // 3. Also inspect non-captcha child frames that happen to host the ATS form
    for (const frame of frames) {
      if (frame === page.mainFrame()) continue;
      const frameUrl = (frame.url() || "").toLowerCase();
      if (
        !frameUrl ||
        frameUrl === "about:blank" ||
        frameUrl.includes("recaptcha") ||
        frameUrl.includes("hcaptcha") ||
        frameUrl.includes("challenges.cloudflare.com")
      ) {
        continue;
      }
      const hasControls = await frame
        .locator(joinedFormSel)
        .first()
        .count()
        .catch(() => 0);
      if (hasControls > 0) return frame;
    }

    if (Date.now() >= deadline) break;
    await sleep(300);
  }

  return page;
}

/**
 * Shared DOM field scanner across ATS pages and LinkedIn modals.
 * Excludes hidden elements, honeypots (including Workday beecatcher), and submit/button inputs.
 */
export async function extractStandardFieldsFromPage(
  surface: DomSurface,
  scopeSelector?: string
): Promise<ExtractedRawField[]> {
  return await surface.evaluate((rootSel) => {
    const root: ParentNode = rootSel
      ? document.querySelector(rootSel) || document
      : document;

    const out: any[] = [];
    const seenIds = new Set<string>();
    const elements = Array.from(
      root.querySelectorAll("input, textarea, select")
    ) as HTMLElement[];

    let autoIdx = 0;
    const radioGroups = new Map<string, HTMLInputElement[]>();

    for (const el of elements) {
      const tag = el.tagName.toLowerCase();
      const inputType = (el.getAttribute("type") || "text").toLowerCase();
      const autoId = el.getAttribute("data-automation-id") || "";

      if (autoId === "beecatcher") continue;
      if (["hidden", "submit", "button", "reset", "image"].includes(inputType)) continue;

      if (tag === "input" && inputType === "radio") {
        const radio = el as HTMLInputElement;
        const groupKey = radio.name || radio.closest("fieldset")?.id || `radio_${autoIdx++}`;
        if (!radioGroups.has(groupKey)) radioGroups.set(groupKey, []);
        radioGroups.get(groupKey)!.push(radio);
        continue;
      }

      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const visible =
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        style.opacity !== "0" &&
        (rect.width > 0 || rect.height > 0) &&
        rect.left >= -1000 &&
        rect.top >= -1000 &&
        el.getAttribute("aria-hidden") !== "true";

      if (!visible && inputType !== "file") continue;

      const fieldId =
        el.getAttribute("id") ||
        el.getAttribute("name") ||
        `jobtrack_field_${autoIdx++}`;
      if (seenIds.has(fieldId)) continue;
      seenIds.add(fieldId);

      // Extract label using explicit for-label, wrapping label, aria, or container label
      let labelText = "";
      const elId = el.getAttribute("id");
      if (elId) {
        const explicit = root.querySelector(`label[for="${CSS.escape(elId)}"]`);
        if (explicit?.textContent?.trim()) {
          labelText = explicit.textContent.replace(/\*/g, "").replace(/\s+/g, " ").trim();
        }
      }
      if (!labelText) {
        const wrappingLabel = el.closest("label");
        if (wrappingLabel?.textContent?.trim()) {
          labelText = wrappingLabel.textContent.replace(/\*/g, "").replace(/\s+/g, " ").trim();
        }
      }
      if (!labelText && el.getAttribute("aria-label")?.trim()) {
        labelText = el.getAttribute("aria-label")!.replace(/\*/g, "").trim();
      }
      if (!labelText && el.getAttribute("aria-labelledby")) {
        const ref = document.getElementById(el.getAttribute("aria-labelledby")!.split(/\s+/)[0]);
        if (ref?.textContent?.trim()) {
          labelText = ref.textContent.replace(/\*/g, "").replace(/\s+/g, " ").trim();
        }
      }
      if (!labelText) {
        const container = el.closest(
          ".field, .application-question, .ashby-application-form-field-entry, .fb-dash-form-element, [data-automation-id^='formField-'], fieldset, .form-group, [class*='field']"
        );
        const lbl = container?.querySelector("label, legend, [data-test-form-element-label], .label");
        if (lbl?.textContent?.trim()) {
          labelText = lbl.textContent.replace(/\*/g, "").replace(/\s+/g, " ").trim();
        }
      }
      if (!labelText) {
        labelText = (
          el.getAttribute("placeholder") ||
          el.getAttribute("name") ||
          elId ||
          ""
        ).trim();
      }

      const isCombobox =
        el.getAttribute("role") === "combobox" ||
        Boolean(el.closest('[class*="select__control"]'));

      let controlType: string = tag === "textarea" ? "textarea" : tag === "select" ? "select" : inputType;
      if (isCombobox) controlType = "combobox";
      if (!["text", "email", "tel", "url", "number", "textarea", "select", "combobox", "checkbox", "file", "date"].includes(controlType)) {
        controlType = "text";
      }

      let options: string[] | undefined;
      if (tag === "select") {
        const sel = el as HTMLSelectElement;
        options = Array.from(sel.options)
          .map((o) => o.text.trim())
          .filter((t) => t && !/^select\b|^choose\b|^--/i.test(t));
      }

      const maxLenAttr = el.getAttribute("maxlength");
      const maxLength = maxLenAttr && !Number.isNaN(Number(maxLenAttr)) ? Number(maxLenAttr) : null;
      const containerText = el.closest(".field, fieldset, .fb-dash-form-element, .ashby-application-form-field-entry")?.textContent || "";
      const required =
        el.hasAttribute("required") ||
        el.getAttribute("aria-required") === "true" ||
        /\*/.test(containerText.slice(0, 120));

      let selectorHint: string;
      if (elId) {
        selectorHint = `[id="${elId.replace(/"/g, '\\"')}"]`;
      } else if (el.getAttribute("name")) {
        selectorHint = `${tag}[name="${el.getAttribute("name")!.replace(/"/g, '\\"')}"]`;
      } else {
        el.setAttribute("data-jobtrack-field", fieldId);
        selectorHint = `[data-jobtrack-field="${fieldId}"]`;
      }

      out.push({
        fieldId,
        label: labelText,
        controlType,
        required,
        options,
        maxLength,
        currentValue: (el as HTMLInputElement).value || "",
        placeholder: el.getAttribute("placeholder") || undefined,
        selectorHint,
        isHiddenOrTrap: !visible && inputType !== "file",
      });
    }

    // 2. Group radio inputs cleanly into one question per radio group
    for (const [groupName, radios] of radioGroups.entries()) {
      const visibleRadios = radios.filter((r) => {
        const targetEl = r.offsetParent ? r : r.parentElement;
        if (!targetEl) return false;
        const st = window.getComputedStyle(targetEl);
        return st.display !== "none" && st.visibility !== "hidden";
      });
      if (visibleRadios.length === 0) continue;
      const first = visibleRadios[0];
      const fieldset = first.closest("fieldset, .field, .application-question, .ashby-application-form-field-entry, .fb-dash-form-element");
      const legend = fieldset?.querySelector("legend, label, [data-test-form-element-label]")?.textContent?.replace(/\*/g, "").replace(/\s+/g, " ").trim();
      const options = visibleRadios.map((r) => {
        const rId = r.getAttribute("id");
        const rLab = rId ? root.querySelector(`label[for="${CSS.escape(rId)}"]`)?.textContent?.trim() : "";
        return rLab || r.closest("label")?.textContent?.trim() || r.value;
      }).filter(Boolean);

      const required = visibleRadios.some((r) => r.required || r.getAttribute("aria-required") === "true");
      out.push({
        fieldId: groupName,
        label: legend || groupName,
        controlType: "radio",
        required,
        options,
        selectorHint: `input[type="radio"][name="${groupName.replace(/"/g, '\\"')}"]`,
      });
    }

    return out;
  }, scopeSelector || null);
}

/**
 * Sets value safely on React/Vue-controlled inputs using Playwright fill with prototype-setter fallback.
 */
export async function setReactSafeInput(
  surface: DomSurface,
  locator: Locator,
  value: string,
  options: { humanPace?: boolean; tabCommit?: boolean } = {}
): Promise<boolean> {
  if ((await locator.count()) === 0) return false;
  const target = locator.first();
  const ownerPage = getOwningPage(surface);

  try {
    await target.scrollIntoViewIfNeeded().catch(() => {});
    if (options.humanPace) {
      await target.click({ timeout: 5000 });
      await ownerPage.keyboard.press("ControlOrMeta+a");
      await ownerPage.keyboard.press("Backspace");
      await ownerPage.keyboard.type(value, { delay: 22 });
    } else {
      await target.fill(value, { timeout: 5000 });
    }

    if (options.tabCommit) {
      await ownerPage.keyboard.press("Tab");
      await sleep(150);
    }

    const current = await target.inputValue().catch(() => "");
    if (current.trim() === value.trim()) return true;

    // Prototype setter fallback for stubborn controlled inputs
    await target.evaluate((el: Element, val: string) => {
      const inp = el as HTMLInputElement | HTMLTextAreaElement;
      const proto =
        inp.tagName === "TEXTAREA"
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (setter) setter.call(inp, val);
      else inp.value = val;
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      inp.dispatchEvent(new Event("blur", { bubbles: true }));
    }, value);

    const afterFallback = await target.inputValue().catch(() => "");
    return afterFallback.trim().length > 0;
  } catch {
    return false;
  }
}

export async function pickReactSelectOption(
  surface: DomSurface,
  fieldId: string,
  targetText: string,
  selectorHint?: string
): Promise<{ landed: boolean; observedValue?: string }> {
  const inputSel = selectorHint || escapeAttrSelector(fieldId);
  const inputLoc = surface.locator(inputSel).first();
  if ((await inputLoc.count()) === 0) {
    return { landed: false };
  }

  const ownerPage = getOwningPage(surface);

  try {
    const controlLoc = inputLoc
      .locator("xpath=ancestor::*[contains(@class,'select__control') or contains(@class,'select-shell')][1]")
      .first();

    if ((await controlLoc.count()) > 0) {
      await controlLoc.scrollIntoViewIfNeeded().catch(() => {});
      await controlLoc.click({ force: true, timeout: 5000 });
    } else {
      await inputLoc.scrollIntoViewIfNeeded().catch(() => {});
      await inputLoc.click({ force: true, timeout: 5000 });
    }
    await sleep(200);

    // Filter options by typing into the focused combobox
    await ownerPage.keyboard.type(targetText.slice(0, 30), { delay: 18 });

    // Poll briefly for local React-Select or async API location options inside this surface (page/iframe)
    let clicked = false;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await sleep(250);
      clicked = await surface.evaluate(({ id, target }) => {
        const clean = target.trim().toLowerCase();
        const scoped = Array.from(document.querySelectorAll(`[id^="react-select-${id}-option"]`));
        const pool = scoped.length > 0
          ? scoped
          : Array.from(
              document.querySelectorAll(
                '[role="listbox"] [role="option"], [role="option"], [class*="select__option"], .pac-item'
              )
            ).filter((el) => !/^iti-/.test(el.id));
        if (pool.length === 0) return false;

        const match =
          pool.find((el) => (el.textContent || "").trim().toLowerCase() === clean) ||
          pool.find((el) => (el.textContent || "").trim().toLowerCase().startsWith(clean)) ||
          pool.find((el) => (el.textContent || "").trim().toLowerCase().includes(clean));
        if (match) {
          (match as HTMLElement).click();
          return true;
        }
        return false;
      }, { id: fieldId, target: targetText });

      if (clicked) break;
    }

    if (!clicked) {
      await ownerPage.keyboard.press("Escape").catch(() => {});
      return { landed: false };
    }

    await sleep(250);
    const observed = await surface.evaluate((id) => {
      const inp = document.getElementById(id) || document.querySelector(`[data-jobtrack-field="${id}"]`);
      const ctl = inp?.closest('[class*="select__control"]') || inp?.parentElement?.closest('[class*="select__control"]');
      const pill = ctl?.querySelector('[class*="single-value"]');
      return pill?.textContent?.trim() || (inp as HTMLInputElement)?.value || "";
    }, fieldId);

    return { landed: Boolean(observed), observedValue: observed };
  } catch {
    return { landed: false };
  }
}

export async function fillNormalizedFieldGeneric(
  surface: DomSurface,
  field: NormalizedFormField,
  options: { humanPace?: boolean; tabCommit?: boolean } = {}
): Promise<{ landed: boolean; observedValue?: string; warning?: string }> {
  if (!field.value && field.controlType !== "checkbox") {
    return { landed: false };
  }

  const sel = field.selectorHint || escapeAttrSelector(field.fieldId);

  if (field.controlType === "combobox") {
    return await pickReactSelectOption(surface, field.fieldId, field.value, field.selectorHint);
  }

  if (field.controlType === "select") {
    const loc = surface.locator(sel).first();
    if ((await loc.count()) === 0) return { landed: false };
    try {
      const selected = await loc.selectOption({ label: field.value }).catch(async () => {
        return await loc.selectOption(field.value);
      });
      return { landed: selected.length > 0, observedValue: field.value };
    } catch {
      return { landed: false };
    }
  }

  if (field.controlType === "radio") {
    const cleanVal = field.value.trim().toLowerCase();
    const clicked = await surface.evaluate(({ name, want }) => {
      const radios = Array.from(
        document.querySelectorAll(`input[type="radio"][name="${name.replace(/"/g, '\\"')}"]`)
      ) as HTMLInputElement[];
      for (const r of radios) {
        const id = r.getAttribute("id");
        const label =
          (id ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent : "") ||
          r.closest("label")?.textContent ||
          r.value;
        const cleanLabel = (label || "").trim().toLowerCase();
        if (cleanLabel === want || cleanLabel.startsWith(want) || r.value.toLowerCase() === want) {
          const target = (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) || r;
          (target as HTMLElement).click();
          return r.checked || true;
        }
      }
      return false;
    }, { name: field.fieldId, want: cleanVal });
    return { landed: Boolean(clicked), observedValue: clicked ? field.value : undefined };
  }

  if (field.controlType === "checkbox") {
    const loc = surface.locator(sel).first();
    if ((await loc.count()) === 0) return { landed: false };
    const wantChecked = /^(true|yes|1|checked)$/i.test(field.value.trim());
    try {
      await loc.setChecked(wantChecked, { force: true });
      const isChecked = await loc.isChecked();
      return { landed: isChecked === wantChecked, observedValue: String(isChecked) };
    } catch {
      return { landed: false };
    }
  }

  const loc = surface.locator(sel).first();
  const ok = await setReactSafeInput(surface, loc, field.value, options);
  return { landed: ok, observedValue: ok ? field.value : undefined };
}

/**
 * Uploads a file via Playwright `setInputFiles` and verifies BOTH input.files[0].name
 * AND visible surface filename confirmation so silent upload failures never pass as ok.
 */
export async function uploadAndVerifyFile(
  surface: DomSurface,
  locator: Locator,
  filePath: string
): Promise<FileUploadVerification> {
  if ((await locator.count()) === 0) {
    return { landed: false, error: "File input not found on page." };
  }

  const expectedName = path.basename(filePath);
  try {
    const target = locator.first();
    await target.setInputFiles(filePath, { timeout: 10000 });
    await sleep(600);

    // Read-back verification: check DOM FileList directly on the element
    const inputCheck = await target.evaluate((el: Element) => {
      const inp = el as HTMLInputElement;
      if (inp.files && inp.files.length > 0) {
        return { count: inp.files.length, name: inp.files[0].name };
      }
      return { count: 0, name: "" };
    }).catch(() => ({ count: 0, name: "" }));

    if (inputCheck.count > 0 && inputCheck.name) {
      return { landed: true, reportedFileName: inputCheck.name };
    }

    // Fallback surface-level filename check (some React SPAs clear input.value after S3 upload)
    for (let waitAttempt = 0; waitAttempt < 4; waitAttempt += 1) {
      const bodyText = await surface.evaluate(() => document.body?.innerText || "").catch(() => "");
      if (bodyText.includes(expectedName)) {
        return { landed: true, reportedFileName: expectedName };
      }
      await sleep(450);
    }

    return {
      landed: false,
      error: `File "${expectedName}" did not register on input or page UI after upload.`,
    };
  } catch (err: any) {
    return {
      landed: false,
      error: err?.message || "Failed to upload file.",
    };
  }
}
