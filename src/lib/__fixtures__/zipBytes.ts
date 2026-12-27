/** Byte edits on a real ZIP, to build hostile inputs that JSZip would normalise. */

/** Rename one entry in both the local and central headers. The names must be the same length. */
export function renameZipEntry(bytes: Uint8Array, from: string, to: string): Uint8Array {
  if (from.length !== to.length) throw new Error('Names must be the same length.');
  const text = Buffer.from(bytes).toString('latin1').split(from).join(to);
  return new Uint8Array(Buffer.from(text, 'latin1'));
}

/** Replace the declared uncompressed size in every local and central header. */
export function declareZipSize(bytes: Uint8Array, size: number): Uint8Array {
  const out = Buffer.from(bytes);
  const central = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
  const local = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  for (let at = out.indexOf(central); at !== -1; at = out.indexOf(central, at + 4)) {
    out.writeUInt32LE(size, at + 24);
  }
  for (let at = out.indexOf(local); at !== -1; at = out.indexOf(local, at + 4)) {
    out.writeUInt32LE(size, at + 22);
  }
  return new Uint8Array(out);
}
