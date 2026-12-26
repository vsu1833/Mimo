import "server-only";
import { readMarkdown, type MarkdownText } from "../markdown";
import { safeFetch, safeFetchJson } from "../net/safe-fetch";

/**
 * A project on GitHub, through GitHub's own public API: what it is, what it's
 * written in, and its README. No key is needed; without one GitHub answers 60
 * questions an hour, and past that the project's page is read like any other.
 */

export interface Repository {
  owner: string;
  name: string;
  description: string | null;
  homepage: string | null;
  language: string | null;
  license: string | null;
  topics: string[];
  /** When something last changed in it. */
  updatedAt: string | null;
  archived: boolean;
  createdAt: string | null;
  readme: MarkdownText | null;
}

/** First words of an address that aren't somebody's name. */
const NOT_OWNERS = new Set(
  "about apps collections contact customer-stories enterprise events explore features issues login marketplace new notifications orgs organizations pricing pulls readme search security sessions settings signup site sponsors stars team topics trending users watching".split(
    " ",
  ),
);

/** The project an address leads to: its front page, not a file or an issue in it. */
export function repositoryIn(address: string): { owner: string; name: string } | null {
  const url = new URL(address);
  if (url.hostname !== "github.com") return null;
  const [owner, project, ...rest] = url.pathname.split("/").filter(Boolean);
  const name = project?.replace(/\.git$/, "");
  if (!owner || !name || rest.length || NOT_OWNERS.has(owner.toLowerCase())) return null;
  return /^[\w-]{1,39}$/.test(owner) && /^[\w.-]{1,100}$/.test(name) ? { owner, name } : null;
}

interface Answer {
  name?: string;
  owner?: { login?: string };
  description?: string | null;
  homepage?: string | null;
  language?: string | null;
  license?: { spdx_id?: string | null; name?: string | null } | null;
  topics?: string[];
  pushed_at?: string | null;
  created_at?: string | null;
  archived?: boolean;
}

/** Throws a FetchError when GitHub doesn't answer, or not any more this hour. */
export async function readRepository({ owner, name }: { owner: string; name: string }) {
  const address = `https://api.github.com/repos/${owner}/${name}`;
  const [about, readme] = await Promise.all([
    safeFetchJson<Answer>(address, {
      accept: "application/vnd.github+json",
      maxBytes: 300_000,
      timeoutMs: 6000,
    }),
    // Not every project has one.
    safeFetch(`${address}/readme`, {
      accept: "application/vnd.github.raw+json",
      maxBytes: 400_000,
      allowTruncated: true,
      timeoutMs: 6000,
    }).then(
      (response) => readMarkdown(response.body.toString("utf8")),
      () => null,
    ),
  ]);
  const license = about.license?.spdx_id;
  return {
    owner: about.owner?.login ?? owner,
    name: about.name ?? name,
    description: about.description?.trim() || null,
    homepage: about.homepage?.trim() || null,
    language: about.language ?? null,
    license: license && license !== "NOASSERTION" ? license : null,
    topics: about.topics ?? [],
    updatedAt: about.pushed_at ?? null,
    createdAt: about.created_at ?? null,
    archived: about.archived === true,
    readme,
  } satisfies Repository;
}

/** The picture GitHub itself shows for a project that's shared somewhere. */
export const repositoryPicture = ({ owner, name }: { owner: string; name: string }) =>
  `https://opengraph.githubassets.com/1/${owner}/${name}`;
