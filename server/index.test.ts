import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tsxBin = path.join(root, "node_modules", ".bin", "tsx");

function runIndex(databaseUrl: string | undefined) {
  const env = { ...process.env };

  if (databaseUrl === undefined) {
    delete env.DATABASE_URL;
  } else {
    env.DATABASE_URL = databaseUrl;
  }

  return new Promise<{ code: number; stderr: string; stdout: string }>((resolve, reject) => {
    const child = spawn(tsxBin, ["server/index.ts"], {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Сервер не завершился"));
    }, 30000);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stderr, stdout });
    });
  });
}

describe("server startup", () => {
  it("без DATABASE_URL завершается и не слушает порт", async () => {
    const result = await runIndex(undefined);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("DATABASE_URL не задан");
    expect(result.stdout).not.toContain("Мок-сервер");
  }, 40000);

  it("с пустым DATABASE_URL завершается и не слушает порт", async () => {
    const result = await runIndex("   ");

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("DATABASE_URL не задан");
    expect(result.stdout).not.toContain("Мок-сервер");
  }, 40000);

  it("с адресом не PostgreSQL завершается и не слушает порт", async () => {
    const result = await runIndex("http://127.0.0.1:5432/training_plan");

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("DATABASE_URL не задан");
    expect(result.stdout).not.toContain("Мок-сервер");
  }, 40000);

  it("с недоступной базой завершается и не слушает порт", async () => {
    const result = await runIndex("postgres://training_plan:training_plan@127.0.0.1:1/training_plan");

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("База недоступна");
    expect(result.stdout).not.toContain("Мок-сервер");
  }, 40000);
});
