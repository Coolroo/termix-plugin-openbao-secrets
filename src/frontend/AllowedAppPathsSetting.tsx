import { useEffect, useRef, useState } from "react";
import {
  useTranslation,
  type SettingsComponentProps,
} from "@termix-ssh/plugin-sdk/frontend";
import { Button, Input, PluginIcon } from "@termix-ssh/plugin-sdk/ui";
import {
  appPathLines,
  appPathProblem,
  keptLines,
  MAX_ALLOWED_APP_PATHS,
} from "../shared/app-paths";

/** The setting this editor writes; the manifest keeps it hidden. */
export const ALLOWED_APP_PATHS = "allowedAppPaths";

/** The lines worth saving: trimmed, without the blank ones. */
function cleanLines(lines: readonly string[]): string[] {
  return keptLines(lines) as string[];
}

/** The saved value as editor lines, without the blank ones. */
function linesOf(value: unknown): string[] {
  return keptLines(appPathLines(value) ?? []).map((line) =>
    typeof line === "string" ? line : String(line),
  );
}

/**
 * The admin's "Allowed app paths" (1.0.8): one input per `<app>/<host>`,
 * a remove button on each and an Add button, instead of one text box.
 * The value is a list of strings in the hidden allowedAppPaths field. A
 * text saved by 1.0.7 or older shows one line per entry and is saved as a
 * list the next time an admin changes it. Blank lines stay while editing;
 * they are never saved, nor shown from a saved value. A line that is not
 * `<app>/<host>` says why under it, with the words the server uses when it
 * refuses the save.
 */
export function AllowedAppPathsSetting({
  values,
  setValue,
  running,
}: SettingsComponentProps) {
  const { t } = useTranslation();
  const saved = values[ALLOWED_APP_PATHS];
  const [lines, setLines] = useState<string[]>(() => linesOf(saved));
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const [focusLine, setFocusLine] = useState<number | null>(null);
  // The writes whose value has not come back yet, oldest first. In a
  // plugin frame each write comes back a moment later, typing included,
  // and an older one must not undo the lines typed since.
  const pending = useRef<string[]>([]);

  // A save, a reload or a Runbooks settings step can change the value
  // under the editor: show it, unless it is a write of this editor coming
  // back (which also means every older write came back).
  useEffect(() => {
    const next = linesOf(saved);
    const echo = pending.current.indexOf(JSON.stringify(next));
    if (echo >= 0) {
      pending.current.splice(0, echo + 1);
      return;
    }
    pending.current = [];
    setLines((current) =>
      JSON.stringify(cleanLines(current)) === JSON.stringify(next)
        ? current
        : next,
    );
  }, [saved]);

  // A text saved by 1.0.7, when the plugin has not turned it into a list
  // yet: hand the page the list, which core's json field takes on Save.
  useEffect(() => {
    if (running && typeof saved === "string") {
      setValue(ALLOWED_APP_PATHS, linesOf(saved));
    }
  }, [running, saved, setValue]);

  useEffect(() => {
    if (focusLine === null) return;
    inputs.current[focusLine]?.focus();
    setFocusLine(null);
  }, [focusLine]);

  // An empty list still shows one line, so the first entry can be typed in.
  const shown = lines.length === 0 ? [""] : lines;
  const full = cleanLines(lines).length >= MAX_ALLOWED_APP_PATHS;

  const update = (next: string[]) => {
    const value = cleanLines(next);
    pending.current.push(JSON.stringify(value));
    setLines(next);
    setValue(ALLOWED_APP_PATHS, value);
  };
  const add = () => {
    if (full) return;
    update([...shown, ""]);
    setFocusLine(shown.length);
  };

  return (
    <div
      className="flex flex-col gap-1.5 border-b border-border py-3 last:border-0"
      data-allowed-app-paths
    >
      <span className="text-sm font-medium leading-snug">
        {t("settings.allowedAppPaths.label")}
      </span>
      <span className="text-xs leading-snug text-muted-foreground">
        {t("settings.allowedAppPaths.description")}
      </span>
      {shown.map((line, index) => {
        const problem = appPathProblem(line);
        return (
          <div key={index} className="flex flex-col gap-0.5" data-path-line>
            <div className="flex items-center gap-1.5">
              <Input
                ref={(element) => {
                  inputs.current[index] = element;
                }}
                value={line}
                disabled={!running}
                placeholder={t("settings.allowedAppPaths.placeholder")}
                aria-label={t("settings.allowedAppPaths.line", {
                  number: index + 1,
                })}
                aria-invalid={problem ? true : undefined}
                onChange={(event) =>
                  update(
                    shown.map((other, i) =>
                      i === index ? event.target.value : other,
                    ),
                  )
                }
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) {
                    return;
                  }
                  event.preventDefault();
                  if (index < shown.length - 1) {
                    inputs.current[index + 1]?.focus();
                  } else {
                    add();
                  }
                }}
                className="h-8 min-w-0 flex-1 font-mono text-xs"
              />
              <Button
                size="icon-sm"
                variant="ghost"
                title={t("settings.allowedAppPaths.remove")}
                aria-label={t("settings.allowedAppPaths.remove")}
                disabled={!running || (lines.length === 0 && line === "")}
                onClick={() => update(shown.filter((_, i) => i !== index))}
                className="text-muted-foreground hover:text-destructive"
              >
                <PluginIcon name="Trash2" aria-hidden="true" />
              </Button>
            </div>
            {problem && (
              <span className="text-xs text-destructive" data-path-problem>
                {t("settings.allowedAppPaths.problem", {
                  number: index + 1,
                  problem,
                })}
              </span>
            )}
          </div>
        );
      })}
      <Button
        size="xs"
        variant="outline"
        className="self-start"
        disabled={!running || full}
        onClick={add}
      >
        <PluginIcon name="Plus" aria-hidden="true" />
        {t("settings.allowedAppPaths.add")}
      </Button>
      {full && (
        <span className="text-xs text-muted-foreground">
          {t("settings.allowedAppPaths.full", {
            count: MAX_ALLOWED_APP_PATHS,
          })}
        </span>
      )}
    </div>
  );
}
