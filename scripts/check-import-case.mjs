#!/usr/bin/env node
/**
 * Проверяет, что сегменты пути в алиасных импортах @/… совпадают с регистром на диске.
 * Дополняет ESLint: FSD-плагин сравнивает слои без учёта регистра.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const srcDir = process.env.ARCHITECTURE_CHECK_SRC
  ? path.resolve(process.env.ARCHITECTURE_CHECK_SRC)
  : path.join(rootDir, "src");

const importPattern =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\w*{},$]+\s+from\s+)?['"](@\/[^'"]+)['"]|import\s*\(\s*['"](@\/[^'"]+)['"]\s*\)/g;

function stripQuery(specifier) {
  return specifier.split("?")[0];
}

function listDirExact(dir) {
  try {
    return fs.readdirSync(dir);
  } catch {
    return null;
  }
}

function resolveAlias(specifier) {
  if (specifier.endsWith(".css")) {
    return { ok: true };
  }

  const relative = stripQuery(specifier).slice(2);
  const segments = relative.split("/").filter(Boolean);
  let current = srcDir;
  const resolved = [];

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const isLast = index === segments.length - 1;
    const entries = listDirExact(current);
    if (!entries) {
      return { ok: false, reason: `путь не существует: ${path.relative(rootDir, current)}` };
    }

    const dirMatch = entries.find((name) => name.toLowerCase() === segment.toLowerCase());
    const fileMatch = entries.find(
      (name) =>
        name.toLowerCase() === `${segment.toLowerCase()}.ts` ||
        name.toLowerCase() === `${segment.toLowerCase()}.tsx` ||
        name.toLowerCase() === `${segment.toLowerCase()}.css`,
    );

    if (isLast && fileMatch) {
      const baseName = fileMatch.replace(/\.(ts|tsx|css)$/i, "");
      if (baseName !== segment) {
        return {
          ok: false,
          reason: `неверный регистр «${segment}» → «${baseName}» в ${path.relative(rootDir, current)}`,
        };
      }
      return { ok: true };
    }

    if (!dirMatch) {
      return {
        ok: false,
        reason: `сегмент «${segment}» не найден в ${path.relative(rootDir, current)}`,
      };
    }

    if (dirMatch !== segment) {
      return {
        ok: false,
        reason: `неверный регистр «${segment}» → «${dirMatch}» в ${path.relative(rootDir, current)}`,
      };
    }

    resolved.push(dirMatch);
    current = path.join(current, dirMatch);
  }

  const asFile = `${current}.ts`;
  const asTsx = `${current}.tsx`;
  const asIndexTs = path.join(current, "index.ts");
  const asIndexTsx = path.join(current, "index.tsx");
  const asIndexCss = path.join(current, "index.css");

  if (
    fs.existsSync(asFile) ||
    fs.existsSync(asTsx) ||
    fs.existsSync(asIndexTs) ||
    fs.existsSync(asIndexTsx) ||
    fs.existsSync(asIndexCss) ||
    fs.statSync(current, { throwIfNoEntry: false })?.isDirectory()
  ) {
    return { ok: true };
  }

  return { ok: false, reason: `модуль не найден: @/${relative}` };
}

function walk(dir, files = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === "node_modules" || name === "dist") continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      walk(full, files);
    } else if (/\.(ts|tsx|mts|cts)$/.test(name)) {
      files.push(full);
    }
  }
  return files;
}

const violations = [];

for (const file of walk(srcDir)) {
  const content = fs.readFileSync(file, "utf8");
  let match;

  while ((match = importPattern.exec(content)) !== null) {
    const specifier = match[1] ?? match[2];
    const result = resolveAlias(specifier);
    if (!result.ok) {
      violations.push({
        file: path.relative(rootDir, file),
        specifier,
        reason: result.reason,
      });
    }
  }
}

if (violations.length > 0) {
  console.error("Проверка регистра импортов @/* не пройдена:\n");
  for (const v of violations) {
    console.error(`  ${v.file}\n    ${v.specifier}\n    ${v.reason}\n`);
  }
  process.exit(1);
}

console.log("Проверка регистра импортов @/*: OK");