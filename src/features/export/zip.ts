const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
const crc32 = (data: Uint8Array) => ~data.reduce((crc, byte) => TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8), -1) >>> 0;

/** Numbers in the byte order of a ZIP file: [value, bytes], and so on. */
function bytes(...fields: [value: number, size: 2 | 4][]): Uint8Array<ArrayBuffer> {
  const out = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)));
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) out.setUint16(at, value, true);
    else out.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(out.buffer);
}

/** Several files in one. Not compressed, because the pictures in it are already. */
export function zip(files: { name: string; data: Uint8Array<ArrayBuffer> }[], now = new Date()): Blob {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const body: Uint8Array<ArrayBuffer>[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  const length = (parts: Uint8Array[]) => parts.reduce((sum, part) => sum + part.length, 0);
  for (const { name, data } of files) {
    const path = new TextEncoder().encode(name);
    const start = length(body);
    // Version 2.0, names in UTF-8, stored as they are.
    const about = bytes([20, 2], [0x800, 2], [0, 2], [time, 2], [date, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [path.length, 2], [0, 2]);
    body.push(bytes([0x04034b50, 4]), about, path, data);
    index.push(bytes([0x02014b50, 4], [20, 2]), about, bytes([0, 2], [0, 2], [0, 2], [0, 4], [start, 4]), path);
  }
  const end = bytes([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [length(index), 4], [length(body), 4], [0, 2]);
  return new Blob([...body, ...index, end], { type: 'application/zip' });
}
