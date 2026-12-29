/**
 * Pure-JS ISO-BMFF (MP4) Container Metadata Scrubber.
 *
 * Strips non-media metadata boxes (`udta`, `meta`, `uuid` [XMP / C2PA / JUMBF],
 * `jumb`, `free`, `skip`) from the MP4 container and recalculates `stco`/`co64`
 * chunk offset tables so playback remains 100% valid without re-encoding.
 */

const STRIP_BOX_TYPES = new Set(['udta', 'meta', 'uuid', 'jumb', 'free', 'skip']);
const CONTAINER_BOX_TYPES = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf']);

interface BoxHeader {
  type: string;
  offset: number;
  headerSize: number;
  size: number;
  end: number;
}

interface MdatShift {
  oldStart: number;
  oldEnd: number;
  delta: number;
}

export interface CleanMp4Result {
  blob: Blob;
  cleaned: boolean;
  removedBoxes: string[];
  originalBytes: number;
  cleanedBytes: number;
}

function readAscii(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

function readBoxHeader(bytes: Uint8Array, view: DataView, offset: number, limit: number): BoxHeader | null {
  if (offset + 8 > limit) return null;
  const size32 = view.getUint32(offset, false);
  const type = readAscii(bytes, offset + 4);
  let headerSize = 8;
  let size = size32;

  if (size32 === 1) {
    if (offset + 16 > limit) return null;
    const high = view.getUint32(offset + 8, false);
    const low = view.getUint32(offset + 12, false);
    size = high * 0x100000000 + low;
    headerSize = 16;
  } else if (size32 === 0) {
    size = limit - offset;
  }

  if (size < headerSize || offset + size > limit) return null;
  return { type, offset, headerSize, size, end: offset + size };
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function rebuildContainer(
  bytes: Uint8Array,
  view: DataView,
  box: BoxHeader,
  removedBoxes: string[]
): Uint8Array {
  const children: Uint8Array[] = [];
  let cursor = box.offset + box.headerSize;

  while (cursor < box.end) {
    const child = readBoxHeader(bytes, view, cursor, box.end);
    if (!child) {
      // Unexpected structure — keep original box untouched
      return bytes.slice(box.offset, box.end);
    }

    if (STRIP_BOX_TYPES.has(child.type)) {
      removedBoxes.push(`${box.type}.${child.type}`);
    } else if (CONTAINER_BOX_TYPES.has(child.type)) {
      children.push(rebuildContainer(bytes, view, child, removedBoxes));
    } else {
      children.push(bytes.slice(child.offset, child.end));
    }

    cursor = child.end;
  }

  const payload = concatChunks(children);
  const newSize = 8 + payload.length;
  const header = new Uint8Array(8);
  const hView = new DataView(header.buffer);
  hView.setUint32(0, newSize, false);
  header[4] = box.type.charCodeAt(0);
  header[5] = box.type.charCodeAt(1);
  header[6] = box.type.charCodeAt(2);
  header[7] = box.type.charCodeAt(3);

  return concatChunks([header, payload]);
}

function findShiftForOffset(offset: number, shifts: MdatShift[]): number {
  for (const s of shifts) {
    if (offset >= s.oldStart && offset < s.oldEnd) {
      return s.delta;
    }
  }
  // Fallback to first mdat shift if offset falls slightly outside
  return shifts.length > 0 ? shifts[0].delta : 0;
}

function patchChunkOffsetsInPlace(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
  shifts: MdatShift[]
): void {
  let cursor = start;
  while (cursor < end) {
    const box = readBoxHeader(bytes, view, cursor, end);
    if (!box) break;

    if (box.type === 'stco') {
      // FullBox: 4 bytes version+flags, 4 bytes entry_count, then entry_count * uint32
      const countOffset = box.offset + box.headerSize + 4;
      if (countOffset + 4 <= box.end) {
        const count = view.getUint32(countOffset, false);
        let entryPos = countOffset + 4;
        for (let i = 0; i < count && entryPos + 4 <= box.end; i++) {
          const oldOff = view.getUint32(entryPos, false);
          const delta = findShiftForOffset(oldOff, shifts);
          view.setUint32(entryPos, oldOff + delta, false);
          entryPos += 4;
        }
      }
    } else if (box.type === 'co64') {
      // FullBox: 4 bytes version+flags, 4 bytes entry_count, then entry_count * uint64
      const countOffset = box.offset + box.headerSize + 4;
      if (countOffset + 4 <= box.end) {
        const count = view.getUint32(countOffset, false);
        let entryPos = countOffset + 4;
        for (let i = 0; i < count && entryPos + 8 <= box.end; i++) {
          const high = view.getUint32(entryPos, false);
          const low = view.getUint32(entryPos + 4, false);
          const oldOff = high * 0x100000000 + low;
          const newOff = oldOff + findShiftForOffset(oldOff, shifts);
          view.setUint32(entryPos, Math.floor(newOff / 0x100000000), false);
          view.setUint32(entryPos + 4, newOff >>> 0, false);
          entryPos += 8;
        }
      }
    } else if (CONTAINER_BOX_TYPES.has(box.type)) {
      patchChunkOffsetsInPlace(bytes, view, box.offset + box.headerSize, box.end, shifts);
    }

    cursor = box.end;
  }
}

export function stripMp4MetadataBuffer(buffer: ArrayBuffer): CleanMp4Result {
  const bytes = new Uint8Array(buffer);
  const originalBytes = bytes.length;

  if (originalBytes < 16) {
    return {
      blob: new Blob([bytes], { type: 'video/mp4' }),
      cleaned: false,
      removedBoxes: [],
      originalBytes,
      cleanedBytes: originalBytes,
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Verify it looks like an ISO-BMFF / MP4 file (starts with ftyp or valid box)
  const firstBox = readBoxHeader(bytes, view, 0, originalBytes);
  if (!firstBox || (firstBox.type !== 'ftyp' && firstBox.type !== 'moov' && firstBox.type !== 'mdat')) {
    return {
      blob: new Blob([bytes], { type: 'video/mp4' }),
      cleaned: false,
      removedBoxes: [],
      originalBytes,
      cleanedBytes: originalBytes,
    };
  }

  const removedBoxes: string[] = [];
  const outChunks: Uint8Array[] = [];
  const mdatShifts: MdatShift[] = [];

  let cursor = 0;
  let newCursor = 0;

  while (cursor < originalBytes) {
    const box = readBoxHeader(bytes, view, cursor, originalBytes);
    if (!box) {
      // Malformed trailing bytes — return original untouched to avoid breaking playback
      return {
        blob: new Blob([bytes], { type: 'video/mp4' }),
        cleaned: false,
        removedBoxes: [],
        originalBytes,
        cleanedBytes: originalBytes,
      };
    }

    if (STRIP_BOX_TYPES.has(box.type)) {
      removedBoxes.push(box.type);
    } else if (box.type === 'moov') {
      const rebuilt = rebuildContainer(bytes, view, box, removedBoxes);
      outChunks.push(rebuilt);
      newCursor += rebuilt.length;
    } else {
      const slice = bytes.slice(box.offset, box.end);
      if (box.type === 'mdat') {
        mdatShifts.push({
          oldStart: box.offset,
          oldEnd: box.end,
          delta: newCursor - box.offset,
        });
      }
      outChunks.push(slice);
      newCursor += slice.length;
    }

    cursor = box.end;
  }

  if (removedBoxes.length === 0) {
    return {
      blob: new Blob([bytes], { type: 'video/mp4' }),
      cleaned: true,
      removedBoxes: [],
      originalBytes,
      cleanedBytes: originalBytes,
    };
  }

  const rebuiltBytes = concatChunks(outChunks);
  const hasShift = mdatShifts.some((s) => s.delta !== 0);

  if (hasShift) {
    const rebuiltView = new DataView(
      rebuiltBytes.buffer,
      rebuiltBytes.byteOffset,
      rebuiltBytes.byteLength
    );
    patchChunkOffsetsInPlace(rebuiltBytes, rebuiltView, 0, rebuiltBytes.length, mdatShifts);
  }

  return {
    blob: new Blob([rebuiltBytes.buffer as ArrayBuffer], { type: 'video/mp4' }),
    cleaned: true,
    removedBoxes,
    originalBytes,
    cleanedBytes: rebuiltBytes.length,
  };
}
