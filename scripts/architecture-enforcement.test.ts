import path from "node:path";
import { fileURLToPath } from "node:url";

import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const fixturesRoot = path.join(rootDir, "fsd-fixtures");
const eslintConfig = path.join(fixturesRoot, "eslint.config.js");

async function lintFile(relativePath: string) {
  const eslint = new ESLint({
    overrideConfigFile: eslintConfig,
    ignore: false,
  });
  const filePath = path.join(fixturesRoot, relativePath);
  const [result] = await eslint.lintFiles([filePath]);

  return (result?.messages ?? []).filter(
    (message) =>
      message.ruleId?.startsWith("@conarti/feature-sliced") ||
      message.ruleId === "no-restricted-imports",
  );
}

describe(
  "architecture enforcement fixtures",
  () => {
  const validFiles = [
    "src/pages/home/ui/valid-imports-widget.ts",
    "src/features/auth/model/valid-imports-entity.ts",
    "src/entities/user/model/valid-imports-shared.ts",
    "src/features/auth/model/valid-internal-relative.ts",
    "src/pages/home/ui/valid-public-api.ts",
    "src/shared/lib/cross-segment.ts",
  ];

  it.each(validFiles)("допускает корректный импорт: %s", async (file) => {
    const messages = await lintFile(file);
    expect(messages).toEqual([]);
  });

  const invalidCases: Array<{ file: string; rule: string }> = [
    {
      file: "src/features/auth/model/invalid-imports-widget.ts",
      rule: "@conarti/feature-sliced/layers-slices",
    },
    {
      file: "src/entities/user/model/invalid-imports-feature.ts",
      rule: "@conarti/feature-sliced/layers-slices",
    },
    {
      file: "src/features/checkout/model/invalid-neighbor-feature.ts",
      rule: "@conarti/feature-sliced/layers-slices",
    },
    {
      file: "src/pages/home/ui/invalid-deep-import.ts",
      rule: "@conarti/feature-sliced/public-api",
    },
    {
      file: "src/features/auth/model/invalid-type-import.ts",
      rule: "@conarti/feature-sliced/layers-slices",
    },
    {
      file: "src/features/auth/model/invalid-reexport.ts",
      rule: "@conarti/feature-sliced/layers-slices",
    },
    {
      file: "src/features/auth/model/invalid-dynamic-import.ts",
      rule: "@conarti/feature-sliced/layers-slices",
    },
    {
      file: "server/invalid-imports-src.ts",
      rule: "no-restricted-imports",
    },
  ];

  it.each(invalidCases)(
    "блокирует нарушение ($rule) в $file",
    async ({ file, rule }) => {
      const messages = await lintFile(file);
      expect(messages.some((message) => message.ruleId === rule)).toBe(true);
    },
  );

  it("check-import-case блокирует неверный регистр @/*", async () => {
    const { spawnSync } = await import("node:child_process");
    const fs = await import("node:fs");
    const os = await import("node:os");
    const script = path.join(rootDir, "check-import-case.mjs");
    const tempSrc = fs.mkdtempSync(path.join(os.tmpdir(), "tp-case-"));
    const headerDir = path.join(tempSrc, "widgets", "header");
    const probeFile = path.join(tempSrc, "probe.ts");

    fs.mkdirSync(headerDir, { recursive: true });
    fs.writeFileSync(
      path.join(headerDir, "index.ts"),
      "export const Header = 'x';\n",
    );
    fs.writeFileSync(
      probeFile,
      "import { Header } from '@/Widgets/header';\nexport const h = Header;\n",
    );

    const run = spawnSync("node", [script], {
      cwd: path.dirname(rootDir),
      encoding: "utf8",
      env: { ...process.env, ARCHITECTURE_CHECK_SRC: tempSrc },
    });

    fs.rmSync(tempSrc, { recursive: true, force: true });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("Widgets");
  });
  },
  30_000,
);