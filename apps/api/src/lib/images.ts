import { badRequest } from './errors.js';

export type ImageKind = 'jpeg' | 'png' | 'webp';

export interface ImageInfo {
  kind: ImageKind;
  mime: string;
  width: number;
  height: number;
}

const MIME: Record<ImageKind, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
};

export function detectKind(buffer: Buffer): ImageKind | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function jpegSize(buffer: Buffer): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1]!;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = buffer.readUInt16BE(offset + 2);
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

function pngSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 24) return null;
  if (buffer.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function webpSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 30) return null;
  const chunk = buffer.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8 ') {
    return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    const bits = buffer.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') {
    const width = 1 + (buffer[24]! | (buffer[25]! << 8) | (buffer[26]! << 16));
    const height = 1 + (buffer[27]! | (buffer[28]! << 8) | (buffer[29]! << 16));
    return { width, height };
  }
  return null;
}

export function inspectImage(buffer: Buffer): ImageInfo | null {
  const kind = detectKind(buffer);
  if (!kind) return null;
  const size =
    kind === 'jpeg' ? jpegSize(buffer) : kind === 'png' ? pngSize(buffer) : webpSize(buffer);
  if (!size || !size.width || !size.height) return null;
  return { kind, mime: MIME[kind], width: size.width, height: size.height };
}

export interface ImageLimits {
  maxBytes: number;
  minWidth: number;
  minHeight: number;
  maxWidth: number;
  maxHeight: number;
  label: string;
}

export const PORTRAIT_LIMITS: ImageLimits = {
  maxBytes: 12 * 1024 * 1024,
  minWidth: 480,
  minHeight: 640,
  maxWidth: 6000,
  maxHeight: 8000,
  label: 'photo'
};

export const MEDIA_LIMITS: ImageLimits = {
  maxBytes: 15 * 1024 * 1024,
  minWidth: 200,
  minHeight: 200,
  maxWidth: 8000,
  maxHeight: 8000,
  label: 'image'
};

export function assertImage(buffer: Buffer, limits: ImageLimits): ImageInfo {
  if (buffer.length === 0) throw badRequest(`The ${limits.label} file is empty.`);
  if (buffer.length > limits.maxBytes) {
    throw badRequest(
      `The ${limits.label} is too large (${(buffer.length / 1024 / 1024).toFixed(1)} MB). Maximum is ${Math.round(limits.maxBytes / 1024 / 1024)} MB.`
    );
  }
  const info = inspectImage(buffer);
  if (!info) {
    throw badRequest(
      `We could not read this ${limits.label}. Use a JPEG, PNG or WebP file that is not corrupted.`
    );
  }
  if (info.width < limits.minWidth || info.height < limits.minHeight) {
    throw badRequest(
      `The ${limits.label} is too small (${info.width}×${info.height}px). Use at least ${limits.minWidth}×${limits.minHeight}px.`
    );
  }
  if (info.width > limits.maxWidth || info.height > limits.maxHeight) {
    throw badRequest(`The ${limits.label} is too large in dimensions (${info.width}×${info.height}px).`);
  }
  return info;
}
