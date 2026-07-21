const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// Guards against MODULE_NOT_FOUND at app startup: every static relative
// require reachable from the main process must exist on disk (v1.8.0 broke
// on a dead require) and be covered by the electron-builder "files" globs
// (v1.8.1 broke on a file missing from the asar).

const repoRoot = path.join(__dirname, "..", "..");
const builderConfig = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "electron-builder.json"), "utf8")
);

const includes = builderConfig.files.filter((p) => !p.startsWith("!"));
const excludes = builderConfig.files.filter((p) => p.startsWith("!")).map((p) => p.slice(1));

function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") {
          re += "(?:[^/]+/)*";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else {
        re += "[^/]*";
      }
    } else if (".+^${}()|[]\\".includes(c)) {
      re += `\\${c}`;
    } else {
      re += c;
    }
  }
  return new RegExp(`^${re}$`);
}

const includeRes = includes.map(globToRegExp);
const excludeRes = excludes.map(globToRegExp);

function isPackaged(relPath) {
  return includeRes.some((re) => re.test(relPath)) && !excludeRes.some((re) => re.test(relPath));
}

function resolveRelative(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.js`, `${base}.json`, path.join(base, "index.js")];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function collectRequires(file) {
  const source = fs.readFileSync(file, "utf8");
  const specifiers = [];
  const requireRe = /require\(\s*["']([^"']+)["']\s*\)/g;
  let match;
  while ((match = requireRe.exec(source)) !== null) {
    specifiers.push(match[1]);
  }
  return specifiers;
}

test("main-process require graph is packaged by electron-builder", () => {
  const entryPoints = ["main.js", "preload.js"].map((f) => path.join(repoRoot, f));
  const queue = [...entryPoints];
  const visited = new Set();
  const problems = [];

  while (queue.length > 0) {
    const file = queue.pop();
    if (visited.has(file)) continue;
    visited.add(file);

    const relFile = path.relative(repoRoot, file).split(path.sep).join("/");
    if (!isPackaged(relFile)) {
      problems.push(`${relFile} is required but not covered by electron-builder.json "files"`);
      continue;
    }

    for (const specifier of collectRequires(file)) {
      if (!specifier.startsWith(".")) continue;
      const resolved = resolveRelative(file, specifier);
      if (!resolved) {
        problems.push(`${relFile} requires "${specifier}" which does not resolve to a file`);
        continue;
      }
      if (resolved.endsWith(".js") || resolved.endsWith(".json")) {
        queue.push(resolved);
      }
    }
  }

  assert.deepEqual(problems, []);
  assert.ok(visited.size > 10, `require graph suspiciously small: ${visited.size} files`);
});
