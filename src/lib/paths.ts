import type { Collection } from "../../shared/types";

/**
 * Turn a collection id (`jiosaavn:album:123`, `itunes:album:456`, …) into the
 * route CollectionPage understands. Handles the old bare `playlist:` form too.
 */
export function collectionPath(item: Pick<Collection, "id" | "kind">): string {
  const id = item.id;
  if (id.startsWith("playlist:")) {
    return `/playlist/${encodeURIComponent(id.slice("playlist:".length))}`;
  }
  const parts = id.split(":");
  if (parts.length === 3) {
    const [source, kind, raw] = parts;
    if (source === "itunes" && kind === "album") {
      return `/collection/itunes/${encodeURIComponent(raw)}`;
    }
    return `/collection/${encodeURIComponent(kind)}/${encodeURIComponent(raw)}`;
  }
  return `/collection/${encodeURIComponent(id)}`;
}
