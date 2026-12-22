export const APP_VERSION = '0.4.10';
export const GITHUB_REPO_OWNER = 'Alexandros509';
export const GITHUB_REPO_NAME = 'MemoDesk';
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, '');
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
}

function parseSemver(raw: string): ParsedSemver | null {
  const clean = normalizeVersion(raw);
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
  };
}

/**
 * Compares two SemVer strings (`a` vs `b`). Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  // Release version > prerelease version (e.g. 1.0.0 > 1.0.0-rc.1)
  if (pa.prerelease === pb.prerelease) return 0;
  if (pa.prerelease === null) return 1;
  if (pb.prerelease === null) return -1;
  return pa.prerelease > pb.prerelease ? 1 : -1;
}

export function isNewerVersion(candidate: string, current: string = APP_VERSION): boolean {
  return compareSemver(candidate, current) === 1;
}

export interface ReleaseAssetLike {
  name: string;
  browser_download_url: string;
}

export function pickAndroidApkAsset(assets: ReleaseAssetLike[]): string | null {
  const apk = assets.find((a) => a.name.toLowerCase().endsWith('.apk'));
  return apk?.browser_download_url ?? null;
}
