import type { Snapshot, SnapshotNode } from './types';

/**
 * Helpers for iOS snapshots. On iOS the text comes from on-device text
 * recognition of the screen (targets/broadcast), not an accessibility tree:
 * nodes are lines of text with their position, and nothing else — no view
 * ids, no descriptions, no icons. Parsers work on rows: the lines that sit
 * side by side, left to right.
 */

export type Row = { text: string; top: number; bottom: number; nodes: SnapshotNode[] };

/** Snapshots written by the iOS broadcast extension: their app is "ocr:<platform>". */
export function isOcrSnapshot(snapshot: Snapshot): boolean {
  return snapshot.app.startsWith('ocr:');
}

/** Nodes on the same line (vertical centres within half a line), joined left to right. */
export function rowsOf(nodes: SnapshotNode[]): Row[] {
  const sorted = [...nodes].filter((node) => node.t).sort((a, b) => a.b[1] - b.b[1] || a.b[0] - b.b[0]);
  const rows: SnapshotNode[][] = [];
  for (const node of sorted) {
    const last = rows[rows.length - 1]?.[0];
    const centre = (node.b[1] + node.b[3]) / 2;
    if (last && Math.abs((last.b[1] + last.b[3]) / 2 - centre) <= Math.max(4, (last.b[3] - last.b[1]) / 2)) {
      rows[rows.length - 1].push(node);
    } else {
      rows.push([node]);
    }
  }
  return rows.map((row) => {
    const ordered = row.sort((a, b) => a.b[0] - b.b[0]);
    return {
      text: ordered.map((node) => node.t!.trim()).join(' '),
      top: Math.min(...ordered.map((node) => node.b[1])),
      bottom: Math.max(...ordered.map((node) => node.b[3])),
      nodes: ordered,
    };
  });
}

/** Screen width: from the snapshot, or the widest node. */
export function screenWidth(snapshot: Snapshot): number {
  return snapshot.size?.[0] ?? Math.max(1, ...snapshot.nodes.map((node) => node.b[2]));
}

export function screenHeight(snapshot: Snapshot): number {
  return snapshot.size?.[1] ?? Math.max(1, ...snapshot.nodes.map((node) => node.b[3]));
}

/** A row of bare counts under a post ("12  34  1.2K  56K"): icons are not read, only their numbers. */
export function isCountRow(row: Row): boolean {
  return row.nodes.length > 0 && row.nodes.every((node) => COUNT.test(node.t!.trim()));
}

export const COUNT = /^[\d.,]+[KMB]?$/i;
