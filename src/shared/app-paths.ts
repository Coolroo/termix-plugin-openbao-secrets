/**
 * The "Allowed app paths" setting (1.0.5), shared by the backend (which
 * enforces it) and the settings editor (which marks the line at fault).
 *
 * Since 1.0.8 the value is a list of strings, one `<app>/<host>` each. A
 * value saved before then is one text, one `<app>/<host>` per line or comma,
 * and still reads the same way.
 */

export const MAX_ALLOWED_APP_PATHS = 200;
const APP_SEGMENT = /^[A-Za-z0-9._-]{1,64}$/;

/** One `<app>` or `<host>` part: letters, digits, '.', '_', '-'. */
export function isAppSegment(value: unknown): value is string {
  return (
    typeof value === "string" &&
    APP_SEGMENT.test(value) &&
    value !== "." &&
    value !== ".."
  );
}

/**
 * The setting's lines as the editor shows them: a list as it is, and a
 * text saved before 1.0.8 split at its new lines and commas. Null when the
 * value is neither.
 */
export function appPathLines(value: unknown): unknown[] | null {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "string") return value.split(/\r?\n|,/);
  return null;
}

/**
 * The lines worth keeping: each one trimmed, the blank ones dropped. A
 * line that is not text is kept as it is, for the check to refuse.
 */
export function keptLines(lines: readonly unknown[]): unknown[] {
  return lines
    .map((line) => (typeof line === "string" ? line.trim() : line))
    .filter((line) => line !== "");
}

/** Why one line is refused, or null; a blank line is skipped, not refused. */
export function appPathProblem(line: unknown): string | null {
  if (typeof line !== "string") return "is not text";
  const entry = line.trim();
  if (!entry) return null;
  const parts = entry.split("/");
  if (parts.length !== 2 || !parts.every(isAppSegment)) {
    return `"${entry.slice(0, 80)}" is not <app>/<host>: two parts of letters, digits, '.', '_' and '-'`;
  }
  return null;
}

/**
 * The setting's entries (trimmed, without blanks or repeats), or the first
 * problem. `line` is the 0-based line at fault, when one is.
 */
export function parseAllowedAppPaths(value: unknown): {
  entries: string[];
  problem: string | null;
  line?: number;
} {
  const lines = appPathLines(value);
  if (!lines) {
    return { entries: [], problem: "Enter one <app>/<host> per line" };
  }
  const entries: string[] = [];
  for (const [index, line] of lines.entries()) {
    const problem = appPathProblem(line);
    if (problem) {
      return {
        entries: [],
        problem: `Line ${index + 1}: ${problem}`,
        line: index,
      };
    }
    const entry = (line as string).trim();
    if (entry && !entries.includes(entry)) entries.push(entry);
  }
  if (entries.length > MAX_ALLOWED_APP_PATHS) {
    return {
      entries: [],
      problem: `At most ${MAX_ALLOWED_APP_PATHS} app paths`,
    };
  }
  return { entries, problem: null };
}
