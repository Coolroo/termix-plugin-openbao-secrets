import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import {
  renderWithApp,
  type RenderedPluginApp,
} from "@termix-ssh/plugin-sdk/testing";
import type {
  SettingsComponentProps,
  TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import * as plugin from "../../src/frontend/index";
import {
  ALLOWED_APP_PATHS,
  AllowedAppPathsSetting,
} from "../../src/frontend/AllowedAppPathsSetting";
import manifestJson from "../../manifest.json";
import locales from "../../locales/en.json";

const manifest = manifestJson as unknown as PluginManifest;
const text = locales.settings.allowedAppPaths;

let rendered: RenderedPluginApp | null = null;

afterEach(async () => {
  await rendered?.deactivate();
  rendered = null;
});

/** What the settings page holds: every value the editor wrote, in order. */
interface Page {
  writes: unknown[];
  /** Replaces the saved value, as a save, a reload or a settings step does. */
  replace: (value: unknown) => void;
  /** With `lag`: hands back the oldest write not handed back yet. */
  deliver: () => void;
}

/**
 * The editor inside a stand-in for core's settings page, which keeps the
 * values and hands each setValue back as the next render's values.
 */
async function renderEditor(
  initial: unknown,
  options: { running?: boolean; lag?: boolean } = {},
): Promise<Page> {
  const page: Page = { writes: [], replace: () => {}, deliver: () => {} };
  const queue: unknown[] = [];
  function Harness(props: SettingsComponentProps) {
    const [values, setValues] = useState<Record<string, unknown>>(
      initial === undefined ? {} : { [ALLOWED_APP_PATHS]: initial },
    );
    page.replace = (value) => setValues({ [ALLOWED_APP_PATHS]: value });
    page.deliver = () => {
      if (queue.length) page.replace(queue.shift());
    };
    return (
      <AllowedAppPathsSetting
        {...props}
        values={values}
        setValue={(key, value) => {
          page.writes.push(value);
          if (options.lag) queue.push(value);
          else setValues((current) => ({ ...current, [key]: value }));
        }}
      />
    );
  }
  rendered = await renderWithApp(
    {
      activate: (app: TermixApp) => {
        plugin.activate(app);
        app.registerSettingsComponent("harness", Harness);
      },
    },
    { manifest, locales },
  );
  rendered.renderSettingsComponent("harness", {
    pluginId: "openbao-secrets",
    values: {},
    setValue: vi.fn(),
    running: options.running ?? true,
  });
  return page;
}

function lines(): HTMLInputElement[] {
  return screen.getAllByPlaceholderText(text.placeholder) as HTMLInputElement[];
}

describe("the Allowed app paths setting", () => {
  it("is registered, and the manifest keeps the value in a hidden json field", async () => {
    await renderEditor(undefined);
    expect(rendered!.registered.settingsComponents()).toContain(
      "allowed-app-paths",
    );
    const admin = manifest.contributes!.settings!.admin!;
    expect(
      admin.find((field) => field.key === ALLOWED_APP_PATHS),
    ).toMatchObject({ type: "json", hidden: true });
    expect(
      admin.find((field) => field.key === "allowedAppPathsEditor"),
    ).toMatchObject({ type: "custom", component: "allowed-app-paths" });
  });

  it("shows one input per path, and a list's edits as a list", async () => {
    const page = await renderEditor(["a/b", "c/d"]);
    expect(lines().map((input) => input.value)).toEqual(["a/b", "c/d"]);
    fireEvent.change(lines()[1], { target: { value: "c/e" } });
    expect(page.writes.at(-1)).toEqual(["a/b", "c/e"]);
  });

  it("shows a text saved by 1.0.7 one path per line, and saves a list", async () => {
    const page = await renderEditor("a/b\n\nc/d, e/f\r\n");
    expect(lines().map((input) => input.value)).toEqual(["a/b", "c/d", "e/f"]);
    // Core's page sends every value on Save, and its json field refuses
    // the text: the editor hands it the list at once.
    expect(page.writes).toEqual([["a/b", "c/d", "e/f"]]);
    fireEvent.change(lines()[0], { target: { value: "a/x" } });
    expect(page.writes.at(-1)).toEqual(["a/x", "c/d", "e/f"]);
  });

  it("starts with one empty line, which cannot be removed", async () => {
    await renderEditor(undefined);
    expect(lines().map((input) => input.value)).toEqual([""]);
    expect(
      (screen.getByRole("button", { name: text.remove }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("adds a line with Add and with Enter in the last line, and never saves a blank one", async () => {
    const page = await renderEditor(["a/b"]);
    fireEvent.click(screen.getByText(text.add));
    expect(lines()).toHaveLength(2);
    expect(document.activeElement).toBe(lines()[1]);
    expect(page.writes.at(-1)).toEqual(["a/b"]);

    fireEvent.change(lines()[1], { target: { value: " c/d " } });
    expect(page.writes.at(-1)).toEqual(["a/b", "c/d"]);

    // Enter in a line that is not the last moves to the next one.
    fireEvent.keyDown(lines()[0], { key: "Enter" });
    expect(lines()).toHaveLength(2);
    fireEvent.keyDown(lines()[1], { key: "Enter" });
    expect(lines()).toHaveLength(3);
    expect(document.activeElement).toBe(lines()[2]);
    expect(page.writes.at(-1)).toEqual(["a/b", "c/d"]);
  });

  it("removes the line whose button was pressed", async () => {
    const page = await renderEditor(["a/b", "c/d", "e/f"]);
    fireEvent.click(screen.getAllByRole("button", { name: text.remove })[1]);
    expect(lines().map((input) => input.value)).toEqual(["a/b", "e/f"]);
    expect(page.writes.at(-1)).toEqual(["a/b", "e/f"]);
  });

  it("says under a line what is wrong with it, with its number", async () => {
    await renderEditor(["a/b", "nope", "c/d/e"]);
    const rows = [
      ...document.querySelectorAll<HTMLElement>("[data-path-line]"),
    ];
    expect(within(rows[0]).queryByText(/is not <app>/)).toBeNull();
    expect(
      within(rows[1]).getByText(/^Line 2: "nope" is not <app>\/<host>/),
    ).toBeTruthy();
    expect(within(rows[2]).getByText(/^Line 3: "c\/d\/e"/)).toBeTruthy();
    expect(lines()[1].getAttribute("aria-invalid")).toBe("true");
    expect(lines()[0].getAttribute("aria-invalid")).toBeNull();
  });

  it("shows a value that changed under it, and keeps its blank lines otherwise", async () => {
    const page = await renderEditor(["a/b"]);
    fireEvent.click(screen.getByText(text.add));
    expect(lines()).toHaveLength(2);
    // The same paths again (a save's answer): the blank line stays.
    act(() => page.replace(["a/b"]));
    expect(lines()).toHaveLength(2);
    // Other paths (a settings step): the editor shows them.
    act(() => page.replace(["x/y", "z/w"]));
    expect(lines().map((input) => input.value)).toEqual(["x/y", "z/w"]);
  });

  it("keeps what was typed when the frame hands back older writes late", async () => {
    const page = await renderEditor(["a/b"], { lag: true });
    fireEvent.click(screen.getByText(text.add));
    for (const typed of ["c", "c/", "c/d"]) {
      fireEvent.change(lines()[1], { target: { value: typed } });
    }
    fireEvent.keyDown(lines()[1], { key: "Enter" });
    expect(lines()).toHaveLength(3);
    // The writes come back one by one, the oldest first.
    for (let i = 0; i < page.writes.length; i++) act(() => page.deliver());
    expect(lines().map((input) => input.value)).toEqual(["a/b", "c/d", ""]);
    expect(document.activeElement).toBe(lines()[2]);
    // Once they are all back, a change from outside shows again, even to
    // a value the editor wrote before.
    act(() => page.replace(["c"]));
    expect(lines().map((input) => input.value)).toEqual(["c"]);
  });

  it("disables every line and button while the plugin is not running", async () => {
    await renderEditor(["a/b"], { running: false });
    expect(lines()[0].disabled).toBe(true);
    for (const button of screen.getAllByRole("button")) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
  });
});
