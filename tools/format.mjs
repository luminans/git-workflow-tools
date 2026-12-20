import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import prettier from "../vendor/prettier/standalone.js";
import babel from "../vendor/prettier/babel.js";
import estree from "../vendor/prettier/estree.js";
import html from "../vendor/prettier/html.js";
import postcss from "../vendor/prettier/postcss.js";
import typescript from "../vendor/prettier/typescript.js";

const plugins = [babel, estree, html, postcss, typescript];

const parsers = { js: "babel", html: "html" };
const extensions = { js: [".js", ".mjs", ".cjs"], html: [".html", ".htm"] };

// Format only explicitly named files. Parse every file before writing any changes.
export async function formatFiles(kind, files, write = false) {
  if (!Object.hasOwn(parsers, kind)) throw Error("Choose js or html.");
  if (!files.length) throw Error("Provide at least one file.");
  const results = [];
  for (const file of files) {
    if (!extensions[kind].includes(path.extname(file).toLowerCase())) {
      throw Error("Unsupported " + kind + " file: " + file);
    }
    const original = await readFile(file, "utf8");
    const formatted = await prettier.format(original, {
      parser: parsers[kind],
      filepath: file,
      plugins,
      endOfLine: "auto",
    });
    results.push({ file, changed: original !== formatted, formatted });
  }
  if (write) {
    for (const result of results) {
      if (result.changed) await writeFile(result.file, result.formatted);
    }
  }
  return results.map(({ file, changed }) => ({ file, changed }));
}

export async function main(args, log = console) {
  const usage =
    "Usage: node tools/format.mjs js|html [--check|--write] <files...>";
  if (args.includes("--help") || args.includes("-h")) {
    log.log(usage);
    return 0;
  }
  try {
    const [kind, ...rest] = args;
    const modes = rest.filter((arg) => arg.startsWith("-"));
    if (
      modes.length > 1 ||
      modes.some((arg) => !["--check", "--write"].includes(arg))
    ) {
      throw Error(usage);
    }
    const write = modes[0] === "--write";
    const results = await formatFiles(
      kind,
      rest.filter((arg) => !arg.startsWith("-")),
      write,
    );
    for (const result of results) {
      log.log(
        (result.changed
          ? write
            ? "Formatted "
            : "Needs formatting "
          : "Unchanged ") + result.file,
      );
    }
    return !write && results.some((result) => result.changed) ? 1 : 0;
  } catch (error) {
    log.error(error.message);
    return 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  process.exitCode = await main(process.argv.slice(2));
}
