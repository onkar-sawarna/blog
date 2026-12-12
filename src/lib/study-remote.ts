import { gunzipSync } from 'node:zlib';

const TREE =
  'https://api.github.com/repos/onkar-sawarna/system-design-notes/git/trees/main?recursive=1';
const ARCHIVE =
  'https://codeload.github.com/onkar-sawarna/system-design-notes/tar.gz/refs/heads/main';

const UA = 'onkarsawarna-blog';

export type StudyRemote = {
  paths: string[];
  text(path: string): Promise<string | undefined>;
};

let pending: Promise<StudyRemote | null> | null = null;

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': UA,
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function cString(bytes: Uint8Array) {
  const end = bytes.indexOf(0);
  const slice = end === -1 ? bytes : bytes.subarray(0, end);
  return new TextDecoder().decode(slice).trim();
}

function paxPath(body: string) {
  let i = 0;
  while (i < body.length) {
    const space = body.indexOf(' ', i);
    if (space === -1) return;
    const len = Number(body.slice(i, space));
    if (!Number.isFinite(len) || len <= 0) return;
    const rec = body.slice(space + 1, i + len);
    if (rec.startsWith('path=')) return rec.slice('path='.length).replace(/\n$/, '');
    i += len;
  }
}

function repoRelative(name: string) {
  const clean = name.replace(/\0/g, '').replace(/^\.?\//, '');
  const slash = clean.indexOf('/');
  if (slash === -1) return '';
  return clean.slice(slash + 1);
}

export function readStudyArchive(bytes: Uint8Array): { paths: string[]; files: Map<string, string> } {
  const buf = bytes instanceof Buffer ? bytes : Buffer.from(bytes);
  const paths: string[] = [];
  const files = new Map<string, string>();
  let offset = 0;
  let longName: string | undefined;

  while (offset + 512 <= buf.length) {
    const header = buf.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;

    const size = Number.parseInt(cString(header.subarray(124, 136)), 8) || 0;
    const type = String.fromCharCode(header[156] || 0);
    const prefix = cString(header.subarray(345, 500));
    const shortName = cString(header.subarray(0, 100));
    let name = longName ?? (prefix ? `${prefix}/${shortName}` : shortName);
    longName = undefined;

    const dataStart = offset + 512;
    const dataEnd = Math.min(dataStart + size, buf.length);
    const data = buf.subarray(dataStart, dataEnd);
    const blocks = Math.ceil(size / 512);
    offset = dataStart + blocks * 512;

    if (type === 'L') {
      longName = new TextDecoder().decode(data).replace(/\0+$/, '');
      continue;
    }
    if (type === 'x') {
      longName = paxPath(new TextDecoder().decode(data));
      continue;
    }
    if (type !== '0' && type !== '\0') continue;

    const rel = repoRelative(name);
    if (!rel || rel.endsWith('/')) continue;
    paths.push(rel);
    if (rel.toLowerCase().endsWith('.md')) files.set(rel, new TextDecoder().decode(data));
  }

  return { paths, files };
}

async function fetchBytes(url: string, headers: Record<string, string>) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  return new Uint8Array(await res.arrayBuffer());
}

async function fromApi(): Promise<StudyRemote | null> {
  try {
    const res = await fetch(TREE, { headers: authHeaders(), signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { tree?: Array<{ path?: string; type?: string }>; truncated?: boolean };
    const paths = (data.tree ?? [])
      .filter((n) => n.type === 'blob' && typeof n.path === 'string')
      .map((n) => n.path as string);
    if (paths.length === 0 || data.truncated) return null;
    return {
      paths,
      async text(path) {
        try {
          const file = await fetch(
            `https://raw.githubusercontent.com/onkar-sawarna/system-design-notes/main/${path}`,
            { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) },
          );
          if (!file.ok) return undefined;
          return await file.text();
        } catch {
          return undefined;
        }
      },
    };
  } catch {
    return null;
  }
}

async function fromArchive(): Promise<StudyRemote | null> {
  try {
    const gz = await fetchBytes(ARCHIVE, { 'User-Agent': UA });
    if (!gz) return null;
    const tar = gunzipSync(gz);
    const { paths, files } = readStudyArchive(tar);
    if (paths.length === 0) return null;
    return {
      paths,
      async text(path) {
        return files.get(path);
      },
    };
  } catch {
    return null;
  }
}

async function loadRemoteOnce(): Promise<StudyRemote | null> {
  const api = await fromApi();
  if (api) return api;
  return fromArchive();
}

export function loadRemote(): Promise<StudyRemote | null> {
  if (!pending) pending = loadRemoteOnce();
  return pending;
}
