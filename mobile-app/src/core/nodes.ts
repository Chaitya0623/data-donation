import { parseCount } from './metadata.ts';
import type { SnapshotNode } from './types';

/** Helpers shared by the per-app parsers. Pure: they run under `node --test`. */

/** A node's visible text, or else its description. */
export function label(node: SnapshotNode): string {
  return (node.t ?? node.d ?? '').trim();
}

/** Every label a node carries (text and description can differ). */
export function labels(node: SnapshotNode): string[] {
  return [node.t, node.d].map((value) => (value ?? '').trim()).filter(Boolean);
}

/** Top to bottom, then left to right: reading order. */
export function inReadingOrder(nodes: SnapshotNode[]): SnapshotNode[] {
  return [...nodes].sort((a, b) => a.b[1] - b.b[1] || a.b[0] - b.b[0]);
}

/**
 * A count named in any of the labels: countOf(["1.2K reactions"], /reactions?/)
 * → 1200. Accepts "1.2K reactions", "Like video. 12.3K likes", "34 comments".
 */
export function countOf(values: string[], noun: RegExp): number | undefined {
  const pattern = new RegExp(`(?:^|[\\s.,:;(])([\\d.,]+\\s?[KMB]?)\\s+(?:${noun.source})(?=$|[\\s.,;)])`, 'i');
  for (const value of values) {
    const match = pattern.exec(value);
    if (match) {
      const count = parseCount(match[1].replace(/\s/g, ''));
      if (count !== undefined) return count;
    }
  }
  return undefined;
}
