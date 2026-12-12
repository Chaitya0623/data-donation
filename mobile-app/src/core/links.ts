import type { ParsedPost, SnapshotNode } from './types';

/**
 * Web links inside a post: an article or site the post shares. The apps do
 * not put the post's own address in the accessibility tree, so that is not
 * available on the phone; these are the links in its text.
 *
 * Two sources:
 *  - links written out in the text ("nytimes.com/2026/12/…", "https://…"),
 *    which every app shows;
 *  - the target of a tappable link span (`u` on a node), which some apps
 *    give screen readers even when the text shows only a domain or a word.
 */
export const MAX_LINKS = 5;

/** Links written out in a piece of text, without the trailing "…" of a cut-off link. */
export function linksIn(text: string | undefined): string[] {
  const found: string[] = [];
  for (const match of (text ?? '').matchAll(WRITTEN_LINK)) {
    if (match.index > 0 && /[@\w.]/.test(text![match.index - 1])) continue; // an email or @handle
    const link = clean(match[0]);
    if (link) found.push(link);
  }
  return unique(found);
}

/** Adds each post's links: written in its text, or carried by the node that holds its text. */
export function attachLinks(posts: ParsedPost[], nodes: SnapshotNode[]): void {
  for (const post of posts) {
    if (!post.text) continue;
    const head = post.text.slice(0, 30);
    const fromSpans = nodes
      .filter((node) => node.u?.length && sharesText(label(node), post.text!, head))
      .flatMap((node) => node.u!.map(clean).filter((link): link is string => !!link));
    // A written link is often the shown part of a span's target ("example.org"): keep the full one.
    const full = fromSpans.map(keyOf);
    const written = linksIn(post.text).filter((link) => !full.some((key) => key.startsWith(keyOf(link))));
    const links = unique([...fromSpans, ...written]);
    if (links.length) post.links = links;
  }
}

/** Links of the same post read twice: both readings, first reading first. */
export function mergeLinks(current: string[] | undefined, fresh: string[] | undefined): string[] | undefined {
  const links = unique([...(current ?? []), ...(fresh ?? [])]);
  return links.length ? links : undefined;
}

/** "nytimes.com/2026/12/10/climate" from "https://nytimes.com/2026/12/10/climate", for display. */
export function displayLink(link: string): string {
  return link.replace(/^https?:\/\/(www\.)?/i, '');
}

/** Inlined from nodes.ts: links.ts is imported by metadata.ts, which nodes.ts imports. */
function label(node: SnapshotNode): string {
  return (node.t ?? node.d ?? '').trim();
}

function sharesText(value: string, text: string, head: string): boolean {
  if (!value) return false;
  return value.startsWith(head) || (value.length >= 12 && text.includes(value));
}

function clean(raw: string): string | undefined {
  const link = raw.replace(/(…|\.\.\.)$/, '').replace(/[.,;:!?)\]'"]+$/, '');
  if (link.length < 4 || link.length > 500) return undefined;
  const lower = link.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) return link;
  if (/^[a-z]+:/i.test(link)) return undefined; // mailto:, tel:, app links
  return link;
}

function keyOf(link: string): string {
  return displayLink(link).toLowerCase().replace(/\/$/, '');
}

function unique(links: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const link of links) {
    const key = keyOf(link);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(link);
    if (out.length === MAX_LINKS) break;
  }
  return out;
}

/**
 * "https://…", "www.…", or "domain.tld/…" with a common top-level domain (a
 * bare "word.word" is too often not a link: "e.g.", "Mr.Smith").
 */
const WRITTEN_LINK =
  /(?:https?:\/\/[^\s<>"]+|www\.[^\s<>"]+|\b(?:[a-z0-9-]+\.)+(?:com|org|net|edu|gov|io|co|uk|in|news|info|ly|me|tv|be|gl|app|dev|ai|us|ca|au|de|fr|eu|gd|to|link)(?:\/[^\s<>"]*)?(?=$|[\s.,;:!?)\]'"…]))/gi;
