// Executed in the active tab's isolated world. Keep this function self-contained.
export function readPage() {
  if (!/^https?:$/.test(location.protocol)) return null;
  const entries = [
    ...performance.getEntriesByType("navigation"),
    ...performance.getEntriesByType("resource"),
  ];
  const items = [];
  for (const entry of entries) {
    let url;
    try {
      url = new URL(entry.name);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    const isDocument = entry.entryType === "navigation";
    items.push({
      name: isDocument
        ? "Page document"
        : url.pathname.split("/").pop() || url.hostname,
      source: url.hostname,
      type: isDocument ? "document" : entry.initiatorType,
      bytes: entry.transferSize || 0,
      cached: entry.transferSize === 0 && entry.decodedBodySize > 0,
    });
  }
  return {
    host: location.hostname,
    started: performance.timeOrigin,
    page: location.origin + location.pathname,
    items,
    loading: window.document.readyState !== "complete",
  };
}

export function category({ type, name }) {
  if (type === "document") return "Other";
  if (
    ["img", "image"].includes(type) ||
    /\.(avif|webp|png|gif|jpe?g|ico|svg)$/i.test(name)
  )
    return "Images";
  if (type === "script" || /\.m?js$/i.test(name)) return "Scripts";
  if (
    ["audio", "video"].includes(type) ||
    /\.(mp[34]|webm|ogg|wav|m4a)$/i.test(name)
  )
    return "Media";
  if (/\.(woff2?|otf|ttf|css)$/i.test(name)) return "Fonts & CSS";
  return "Other";
}

export function summarize(items) {
  const groups = {
    Images: 0,
    Scripts: 0,
    Media: 0,
    "Fonts & CSS": 0,
    Other: 0,
  };
  let bytes = 0,
    cached = 0,
    hidden = 0;
  const files = [];
  for (const item of items) {
    if (item.bytes > 0) {
      bytes += item.bytes;
      groups[category(item)] += item.bytes;
      files.push(item);
    } else if (item.cached) {
      cached++;
    } else {
      hidden++;
    }
  }
  files.sort((a, b) => b.bytes - a.bytes);
  return { bytes, cached, hidden, groups, files };
}

export function size(bytes) {
  if (bytes < 1000) return bytes + " B";
  const level = Math.min(3, Math.floor(Math.log10(bytes) / 3));
  const amount = bytes / 1000 ** level;
  return (
    Number(amount.toFixed(amount < 10 ? 2 : 1)) +
    " " +
    ["B", "KB", "MB", "GB"][level]
  );
}

export async function pageKey(page) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(page),
  );
  return Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}

export function difference(current, previous) {
  const delta = current - previous;
  return delta === 0
    ? "Same measured size"
    : size(Math.abs(delta)) + (delta > 0 ? " more" : " less");
}

// Snapshots from 0.1 only contain a total. Never treat a missing baseline as zero.
export function largestChange(current, previous) {
  if (!previous) return null;
  let biggest = null;
  for (const [title, bytes] of Object.entries(current)) {
    const baseline = previous[title];
    if (!Number.isSafeInteger(baseline) || baseline < 0) return null;
    const delta = bytes - baseline;
    if (delta && (!biggest || Math.abs(delta) > Math.abs(biggest.delta))) {
      biggest = { title, delta };
    }
  }
  return biggest;
}
