/** Also the limit of the storage bucket. Vercel takes at most 4.5 MB per request. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export const IMAGE_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
} as const;

export type ImageExtension = keyof typeof IMAGE_TYPES;

/** What a file really is, from its first bytes. Names and types can lie. */
export function imageExtension(bytes: Uint8Array): ImageExtension | null {
  const has = (offset: number, ...values: number[]) =>
    values.every((value, index) => bytes[offset + index] === value);
  if (has(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (has(0, 0xff, 0xd8, 0xff)) return "jpg";
  if (has(0, 0x52, 0x49, 0x46, 0x46) && has(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  return null;
}
