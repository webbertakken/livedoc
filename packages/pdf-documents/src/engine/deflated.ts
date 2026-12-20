// Bytes packed as a PDF's FlateDecode reads them (ISO 32000-1, 7.4.4), by the platform's own packer: a browser's and
// Node's alike, so the engine carries no packer of its own.

export async function deflated(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const packed = new Blob([bytes.slice()]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(packed).arrayBuffer());
}
