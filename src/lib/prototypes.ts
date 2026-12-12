import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { STUDY_REPO } from './study-notes';

export const PROTOTYPES_REPO = STUDY_REPO;
export const PROTOTYPES_TREE = `${STUDY_REPO}/tree/main/prototypes`;

const NOTES_ROOT = resolve(process.cwd(), '../system-design-notes');
const PREFIX = 'prototypes/';

export type Prototype = {
  id: string;
  title: string;
  href: string;
  description: string;
  file: string;
};

function titleFromId(id: string) {
  const withoutNum = id.replace(/^\d+-/, '');
  const words = withoutNum.split('-').filter(Boolean);
  if (words.length === 0) return id;
  return words
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (i > 0 && ['vs', 'and', 'or', 'a', 'an', 'the', 'of', 'in', 'on', 'to'].includes(lower)) {
        return lower;
      }
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

function hrefFor(id: string) {
  return `${STUDY_REPO}/tree/main/prototypes/${id}`;
}

function parseReadme(raw: string): { title?: string; description?: string } {
  let title: string | undefined;
  let description: string | undefined;
  let inFence = false;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const h1 = /^#\s+(.+)/.exec(trimmed);
    if (h1 && !title) {
      title = h1[1].trim();
      continue;
    }
    if (description) continue;
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('|') || trimmed.startsWith('-') || trimmed.startsWith('*')) {
      continue;
    }
    if (trimmed.startsWith('[') || /arpitbbhayani|system-design-questions/i.test(trimmed)) {
      continue;
    }
    description = trimmed;
  }
  return { title, description };
}

function itemFrom(id: string, readme?: string): Prototype {
  const parsed = readme ? parseReadme(readme) : {};
  return {
    id,
    title: parsed.title || titleFromId(id),
    href: hrefFor(id),
    description: parsed.description ?? '',
    file: id,
  };
}

async function fromLocalDir(): Promise<Prototype[] | null> {
  const root = join(NOTES_ROOT, 'prototypes');
  try {
    const entries = await readdir(root, { withFileTypes: true });
    const ids = entries
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, 'en'));
    if (ids.length === 0) return null;
    const items: Prototype[] = [];
    for (const id of ids) {
      let readme: string | undefined;
      try {
        readme = await readFile(join(root, id, 'README.md'), 'utf8');
      } catch {
        readme = undefined;
      }
      items.push(itemFrom(id, readme));
    }
    return items;
  } catch {
    return null;
  }
}

async function readmeFromGitHub(id: string): Promise<string | undefined> {
  try {
    const res = await fetch(
      `https://raw.githubusercontent.com/onkar-sawarna/system-design-notes/main/prototypes/${id}/README.md`,
      { headers: { 'User-Agent': 'onkarsawarna-blog' } },
    );
    if (!res.ok) return undefined;
    return await res.text();
  } catch {
    return undefined;
  }
}

async function fromGitHub(): Promise<Prototype[] | null> {
  try {
    const res = await fetch(
      'https://api.github.com/repos/onkar-sawarna/system-design-notes/git/trees/main?recursive=1',
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'onkarsawarna-blog' } },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { tree?: Array<{ path?: string; type?: string }> };
    const ids = new Set<string>();
    for (const node of data.tree ?? []) {
      if (typeof node.path !== 'string' || !node.path.startsWith(PREFIX)) continue;
      const rest = node.path.slice(PREFIX.length);
      const id = rest.split('/')[0];
      if (!id || id.toLowerCase() === 'readme.md') continue;
      ids.add(id);
    }
    if (ids.size === 0) return null;
    const sorted = [...ids].sort((a, b) => a.localeCompare(b, 'en'));
    return await Promise.all(sorted.map(async (id) => itemFrom(id, await readmeFromGitHub(id))));
  } catch {
    return null;
  }
}

export async function loadPrototypes(): Promise<{ items: Prototype[]; source: 'local' | 'github' | 'none' }> {
  const local = await fromLocalDir();
  if (local) return { items: local, source: 'local' };
  const remote = await fromGitHub();
  if (remote) return { items: remote, source: 'github' };
  return { items: [], source: 'none' };
}
