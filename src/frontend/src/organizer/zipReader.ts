export interface NamedBlob {
  name: string;
  blob: Blob;
}

export const maxZipEntries = 500;
export const maxZipTotalBytes = 200 * 1024 * 1024;

const endOfCentralDirectory = 0x06054b50;
const centralDirectoryEntry = 0x02014b50;
const localFileHeader = 0x04034b50;

export class ZipError extends Error {}

async function inflate(data: Uint8Array, size: number): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") {
    throw new ZipError("This browser can't open ZIP files. Upload the files directly instead.");
  }

  const reader = new Response(data as Uint8Array<ArrayBuffer>).body!.pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const output = new Uint8Array(size);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    if (length + value.length > size) {
      await reader.cancel();
      return null;
    }

    output.set(value, length);
    length += value.length;
  }

  return length === size ? output : null;
}

function ignored(path: string): boolean {
  const parts = path.split("/");
  const fileName = parts.at(-1) ?? "";
  return path.endsWith("/") || parts.includes("__MACOSX") || fileName.startsWith(".") || fileName === "";
}

export async function readZip(file: Blob): Promise<NamedBlob[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let end = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 22 - 0xffff); index--) {
    if (view.getUint32(index, true) === endOfCentralDirectory) {
      end = index;
      break;
    }
  }

  if (end < 0) {
    throw new ZipError("This file isn't a valid ZIP archive.");
  }

  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  if (count > maxZipEntries) {
    throw new ZipError(`The ZIP has ${count} entries; at most ${maxZipEntries} are supported.`);
  }

  const decoder = new TextDecoder();
  const entries: NamedBlob[] = [];
  let total = 0;
  for (let entry = 0; entry < count; entry++) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== centralDirectoryEntry) {
      throw new ZipError("The ZIP archive is damaged.");
    }

    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength)).replace(/\\/g, "/");
    offset += 46 + nameLength + extraLength + commentLength;

    if (ignored(name)) {
      continue;
    }

    if (flags & 1) {
      throw new ZipError("Encrypted ZIP files aren't supported.");
    }

    if (compressedSize === 0xffffffff || size === 0xffffffff || localOffset === 0xffffffff) {
      throw new ZipError("This ZIP uses the ZIP64 format, which isn't supported. Zip fewer or smaller files.");
    }

    total += size;
    if (total > maxZipTotalBytes) {
      throw new ZipError("The ZIP unpacks to more than 200 MB, which is too large.");
    }

    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== localFileHeader) {
      throw new ZipError("The ZIP archive is damaged.");
    }

    const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const data = bytes.subarray(start, start + compressedSize);
    let content: Uint8Array | null;
    if (method === 0) {
      content = data.length === size ? data : null;
    } else if (method === 8) {
      content = await inflate(data, size);
    } else {
      throw new ZipError(`"${name}" uses a compression method that isn't supported. Use a normal ZIP.`);
    }

    if (content === null) {
      throw new ZipError(`"${name}" doesn't unpack to the size the ZIP lists. The archive is damaged.`);
    }

    entries.push({ name, blob: new Blob([content as Uint8Array<ArrayBuffer>], { type: "text/plain" }) });
  }

  return entries;
}
