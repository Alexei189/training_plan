const REPO_MARKER = "training_plan";

export function normalizeRepoPath(raw: string, repoRoot?: string): string {
  let path = raw.trim().replace(/\\/g, "/");

  if (repoRoot) {
    const root = repoRoot.replace(/\\/g, "/").replace(/\/$/, "");
    if (path.startsWith(root)) {
      path = path.slice(root.length).replace(/^\//, "");
    }
  }

  const idx = path.indexOf(`/${REPO_MARKER}/`);
  if (idx >= 0) {
    path = path.slice(idx + REPO_MARKER.length + 2);
  }

  return path.replace(/^\.\//, "");
}

export function pathsMatch(tracePath: string, expected: string): boolean {
  const a = normalizeRepoPath(tracePath);
  const b = normalizeRepoPath(expected);
  if (a === b) {
    return true;
  }
  return a.endsWith(`/${b}`) || b.endsWith(`/${a}`);
}

export function pathMatchesAny(path: string, patterns: string[]): boolean {
  const normalized = normalizeRepoPath(path);
  return patterns.some((pattern) => {
    const p = normalizeRepoPath(pattern);
    if (p.includes("*")) {
      const re = new RegExp(
        `^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`,
      );
      return re.test(normalized);
    }
    return pathsMatch(normalized, p);
  });
}