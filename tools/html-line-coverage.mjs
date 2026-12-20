import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Source checks deliberately cover only lines containing local references or IDs.
// Browser interaction coverage is reported separately.
export function reportHtmlLines(root, pages, directory) {
  const output = path.join(directory, "html-lines");
  mkdirSync(output, { recursive: true });
  const rows = [];
  let failures = 0;
  for (const page of pages) {
    const source = readFileSync(path.join(root, page), "utf8");
    const lines = source.split(/\r?\n/);
    const states = lines.map(() => ({ checks: 0, errors: [] }));
    const ids = new Set();
    // Skip comments and raw script/style bodies. Quoted > characters are allowed.
    const tags =
      /<!--[\s\S]*?-->|<(script|style)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<[a-z][\w:-]*\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
    for (const match of source.matchAll(tags)) {
      if (match[0].startsWith("<!--")) continue;
      const opening = match[0].match(/^<(?:[^>"']|"[^"]*"|'[^']*')*>/)[0];
      const attrs =
        /\s(id|href|src|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))/gi;
      for (const attr of opening.matchAll(attrs)) {
        const name = attr[1].toLowerCase();
        if (name === "data" && !/^<object\b/i.test(opening)) continue;
        const value = (attr[2] ?? attr[3] ?? attr[4]).replaceAll("&amp;", "&");
        let error = "";
        if (name === "id") {
          if (ids.has(value)) error = "Duplicate id: " + value;
          ids.add(value);
        } else {
          let url;
          try {
            url = new URL(value, "http://local/" + page);
          } catch {
            error = "Invalid URL: " + value;
          }
          if (url && url.origin !== "http://local") continue;
          if (url && (!value || value.startsWith("#"))) continue;
          if (url) {
            try {
              const target = path.resolve(
                root,
                "." + decodeURIComponent(url.pathname),
              );
              const relative = path.relative(root, target);
              if (
                relative.startsWith("..") ||
                path.isAbsolute(relative) ||
                !existsSync(target)
              )
                error = "Missing local target: " + value;
            } catch {
              error = "Invalid local path: " + value;
            }
          }
        }
        const offset = match.index + attr.index;
        const line = source.slice(0, offset).split("\n").length - 1;
        states[line].checks++;
        if (error) {
          states[line].errors.push(error);
          failures++;
        }
      }
    }
    const checked = states.filter((s) => s.checks).length;
    const failed = states.filter((s) => s.errors.length).length;
    const annotated = lines.map((line, i) => {
      const state = states[i];
      const status = state.errors.length
        ? "FAIL"
        : state.checks
          ? "PASS"
          : "----";
      return (
        String(i + 1).padStart(5) +
        " " +
        status +
        " | " +
        line +
        (state.errors.length ? "  <-- " + state.errors.join("; ") : "")
      );
    });
    writeFileSync(
      path.join(output, encodeURIComponent(page) + ".txt"),
      annotated.join("\n") + "\n",
    );
    rows.push({ page, total: lines.length, checked, failed });
  }
  return { rows, failures };
}
