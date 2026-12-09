import imageCompression from "browser-image-compression";

export const PRIMARY_LONG_EDGE = 1600;
export const FALLBACK_LONG_EDGE = 1200;
export const JPEG_QUALITY = 0.8;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export const LOW_MEMORY_ERROR_MESSAGE =
  "Your phone ran out of memory processing this photo. Close other apps and try again, choose a smaller photo, or upload a PDF scan instead.";

export type ImageDimensions = {
  width: number;
  height: number;
};

export type CompressedImage = {
  blob: Blob;
  mimeType: string;
};

export type PreparedImageResult =
  | {
      blob: Blob;
      mimeType: string;
      usedOriginal: boolean;
      error?: undefined;
    }
  | {
      error: string;
      blob?: undefined;
      mimeType?: undefined;
      usedOriginal?: undefined;
    };

export class LowMemoryImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LowMemoryImageError";
  }
}

export class UnsupportedBitmapResizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedBitmapResizeError";
  }
}

const MEMORY_ERROR_PATTERNS = [
  "low memory",
  "out of memory",
  "unable to complete previous operation",
  "memory",
  "oom",
  "allocation failed",
  "cannot allocate",
  "could not allocate",
  "failed to allocate",
  "exceeds the maximum",
  "maximum canvas",
];

export function isMemoryError(error: unknown): boolean {
  if (error instanceof LowMemoryImageError) return true;
  if (error instanceof RangeError) return true;
  if (!error || typeof error !== "object") {
    if (typeof error === "string") {
      const lower = error.toLowerCase();
      return MEMORY_ERROR_PATTERNS.some((pattern) => lower.includes(pattern));
    }
    return false;
  }

  const name = "name" in error && typeof error.name === "string" ? error.name : "";
  if (name === "QuotaExceededError" || name === "RangeError" || name === "OutOfMemoryError") {
    return true;
  }

  const message =
    "message" in error && typeof error.message === "string" ? error.message.toLowerCase() : "";
  return MEMORY_ERROR_PATTERNS.some((pattern) => message.includes(pattern));
}

function isUnsupportedBitmapApiError(error: unknown): boolean {
  if (error instanceof UnsupportedBitmapResizeError) return true;
  if (isMemoryError(error)) return false;
  if (error instanceof TypeError) return true;
  if (error && typeof error === "object" && "name" in error && error.name === "NotSupportedError") {
    return true;
  }
  return false;
}

function parsePngDimensions(view: DataView): ImageDimensions | null {
  if (view.byteLength < 24) return null;
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A and IHDR chunk at byte 12.
  if (
    view.getUint32(0, false) !== 0x89504e47 ||
    view.getUint32(4, false) !== 0x0d0a1a0a ||
    view.getUint32(12, false) !== 0x49484452
  ) {
    return null;
  }
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return width > 0 && height > 0 ? { width, height } : null;
}

function parseWebpDimensions(bytes: Uint8Array, view: DataView): ImageDimensions | null {
  if (view.byteLength < 30) return null;
  // "RIFF" ... "WEBP"
  if (view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57454250) {
    return null;
  }
  const chunk = view.getUint32(12, false);
  // "VP8X"
  if (chunk === 0x56503858 && bytes.length >= 30) {
    const width = 1 + ((bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16));
    const height = 1 + ((bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16));
    return width > 0 && height > 0 ? { width, height } : null;
  }
  // "VP8 " (lossy)
  if (chunk === 0x56503820 && bytes.length >= 30) {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = view.getUint16(26, true) & 0x3fff;
    const height = view.getUint16(28, true) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  // "VP8L" (lossless)
  if (chunk === 0x5650384c && bytes.length >= 25) {
    if (bytes[20] !== 0x2f) return null;
    const bits = view.getUint32(21, true);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  return null;
}

function parseExifOrientation(view: DataView, start: number, length: number): number | null {
  // Expect "Exif\0\0" followed by 8-byte TIFF header.
  if (length < 14 || start + length > view.byteLength) return null;
  if (view.getUint32(start, false) !== 0x45786966 || view.getUint16(start + 4, false) !== 0x0000) {
    return null;
  }
  const tiffStart = start + 6;
  const endian = view.getUint16(tiffStart, false);
  const littleEndian = endian === 0x4949;
  if (!littleEndian && endian !== 0x4d4d) return null;
  if (view.getUint16(tiffStart + 2, littleEndian) !== 42) return null;

  const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
  const ifdStart = tiffStart + firstIfdOffset;
  if (ifdStart + 2 > start + length) return null;

  const entryCount = view.getUint16(ifdStart, littleEndian);
  for (let i = 0; i < entryCount; i += 1) {
    const entryOffset = ifdStart + 2 + i * 12;
    if (entryOffset + 12 > start + length) break;
    const tag = view.getUint16(entryOffset, littleEndian);
    if (tag === 0x0112) {
      const value = view.getUint16(entryOffset + 8, littleEndian);
      return value >= 1 && value <= 8 ? value : null;
    }
  }
  return null;
}

function isJpegSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

async function parseJpegDimensions(blob: Blob): Promise<ImageDimensions | null> {
  const initialLimit = Math.min(blob.size, 131072);
  if (initialLimit < 4) return null;
  const buffer = await blob.slice(0, initialLimit).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  let orientation: number | null = null;
  let offset = 2;

  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;

    const marker = bytes[offset] ?? 0;
    offset += 1;

    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;

    if (offset + 2 > bytes.length) break;
    const segLen = view.getUint16(offset, false);
    if (segLen < 2) return null;

    if (marker === 0xe1 && orientation === null && offset + segLen <= bytes.length) {
      orientation = parseExifOrientation(view, offset + 2, segLen - 2);
    }

    if (isJpegSofMarker(marker)) {
      if (offset + 7 > bytes.length) return null;
      const rawHeight = view.getUint16(offset + 3, false);
      const rawWidth = view.getUint16(offset + 5, false);
      if (rawWidth <= 0 || rawHeight <= 0) return null;
      return orientation !== null && orientation >= 5 && orientation <= 8
        ? { width: rawHeight, height: rawWidth }
        : { width: rawWidth, height: rawHeight };
    }

    const nextOffset = offset + segLen;
    if (nextOffset >= bytes.length && nextOffset < blob.size) {
      // Large APP/EXIF/ICC segment extended past the initial 128 KB slice.
      // Step through remaining marker headers with tiny slices without loading the file.
      let absOffset = nextOffset;
      for (let hops = 0; hops < 64 && absOffset + 9 <= blob.size; hops += 1) {
        const headerBuf = await blob
          .slice(absOffset, Math.min(absOffset + 16, blob.size))
          .arrayBuffer();
        const headerBytes = new Uint8Array(headerBuf);
        const headerView = new DataView(headerBuf);

        let local = 0;
        if (headerBytes[local] !== 0xff) return null;
        while (local < headerBytes.length && headerBytes[local] === 0xff) {
          local += 1;
        }
        if (local >= headerBytes.length) return null;

        const nextMarker = headerBytes[local] ?? 0;
        local += 1;

        if (nextMarker === 0xd9 || nextMarker === 0xda) return null;
        if (nextMarker === 0x01 || (nextMarker >= 0xd0 && nextMarker <= 0xd8)) {
          absOffset += local;
          continue;
        }

        if (local + 2 > headerBytes.length) return null;
        const nextSegLen = headerView.getUint16(local, false);
        if (nextSegLen < 2) return null;

        if (isJpegSofMarker(nextMarker)) {
          if (local + 7 > headerBytes.length) return null;
          const rawHeight = headerView.getUint16(local + 3, false);
          const rawWidth = headerView.getUint16(local + 5, false);
          if (rawWidth <= 0 || rawHeight <= 0) return null;
          return orientation !== null && orientation >= 5 && orientation <= 8
            ? { width: rawHeight, height: rawWidth }
            : { width: rawWidth, height: rawHeight };
        }

        absOffset += local + nextSegLen;
      }
      return null;
    }

    offset = nextOffset;
  }

  return null;
}

/**
 * Reads image dimensions (accounting for JPEG EXIF orientation) from a small
 * leading slice so we never decode the full-resolution image into memory.
 */
export async function readImageDimensions(file: Blob): Promise<ImageDimensions | null> {
  try {
    if (file.type === "image/png") {
      const buf = await file.slice(0, 32).arrayBuffer();
      return parsePngDimensions(new DataView(buf));
    }
    if (file.type === "image/webp") {
      const buf = await file.slice(0, 32).arrayBuffer();
      return parseWebpDimensions(new Uint8Array(buf), new DataView(buf));
    }
    if (file.type === "image/jpeg") {
      return await parseJpegDimensions(file);
    }
    return null;
  } catch {
    return null;
  }
}

export function buildBitmapResizeOptions(
  dimensions: ImageDimensions | null,
  maxLongEdge: number,
): ImageBitmapOptions {
  if (!dimensions) {
    return {
      resizeWidth: maxLongEdge,
      resizeQuality: "medium",
      imageOrientation: "from-image",
    };
  }
  const { width, height } = dimensions;
  if (width <= maxLongEdge && height <= maxLongEdge) {
    return {
      imageOrientation: "from-image",
    };
  }
  if (width >= height) {
    return {
      resizeWidth: maxLongEdge,
      resizeQuality: "medium",
      imageOrientation: "from-image",
    };
  }
  return {
    resizeHeight: maxLongEdge,
    resizeQuality: "medium",
    imageOrientation: "from-image",
  };
}

export type CanvasLike = {
  width: number;
  height: number;
  getContext: (contextId: "2d") => {
    fillStyle: string | CanvasGradient | CanvasPattern;
    fillRect: (x: number, y: number, w: number, h: number) => void;
    drawImage: (image: ImageBitmap, dx: number, dy: number, dw: number, dh: number) => void;
  } | null;
  toBlob: (callback: BlobCallback, type?: string, quality?: number) => void;
};

export type ImageProcessorDeps = {
  createBitmap?: (file: Blob, options?: ImageBitmapOptions) => Promise<ImageBitmap>;
  createCanvas?: () => CanvasLike;
  fallbackCompress?: (file: File, maxLongEdge: number) => Promise<CompressedImage>;
  readDimensions?: (file: Blob) => Promise<ImageDimensions | null>;
};

function defaultCreateCanvas(): CanvasLike {
  return document.createElement("canvas");
}

function canvasToJpegBlob(canvas: CanvasLike, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

async function defaultFallbackCompress(file: File, maxLongEdge: number): Promise<CompressedImage> {
  const compressed = await imageCompression(file, {
    maxWidthOrHeight: maxLongEdge,
    initialQuality: JPEG_QUALITY,
    useWebWorker: false,
    maxIteration: 1,
    fileType: "image/jpeg",
  });
  return {
    blob: compressed,
    mimeType: compressed.type || "image/jpeg",
  };
}

async function compressOnceWithBitmap(
  file: File,
  maxLongEdge: number,
  deps: {
    createBitmap: (file: Blob, options?: ImageBitmapOptions) => Promise<ImageBitmap>;
    createCanvas: () => CanvasLike;
    readDimensions: (file: Blob) => Promise<ImageDimensions | null>;
  },
): Promise<CompressedImage> {
  let bitmap: ImageBitmap | null = null;
  let canvas: CanvasLike | null = null;

  try {
    const dimensions = await deps.readDimensions(file);
    const options = buildBitmapResizeOptions(dimensions, maxLongEdge);
    bitmap = await deps.createBitmap(file, options);

    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > maxLongEdge ? maxLongEdge / longest : 1;
    const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
    const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

    canvas = deps.createCanvas();
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new LowMemoryImageError("Canvas 2D context unavailable due to low memory");
    }

    if (file.type !== "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }

    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    bitmap.close();
    bitmap = null;

    const blob = await canvasToJpegBlob(canvas, JPEG_QUALITY);
    if (!blob) {
      throw new LowMemoryImageError("Canvas toBlob returned null due to low memory");
    }

    return { blob, mimeType: "image/jpeg" };
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // Ignore cleanup errors.
      }
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

async function compressOnce(
  file: File,
  maxLongEdge: number,
  deps: ImageProcessorDeps,
): Promise<CompressedImage> {
  const createBitmap =
    deps.createBitmap ??
    (typeof createImageBitmap === "function" ? createImageBitmap.bind(globalThis) : undefined);
  const canUseBitmap =
    typeof createBitmap === "function" &&
    (deps.createCanvas !== undefined || typeof document !== "undefined");
  const fallbackCompress = deps.fallbackCompress ?? defaultFallbackCompress;

  if (!canUseBitmap) {
    return fallbackCompress(file, maxLongEdge);
  }

  try {
    return await compressOnceWithBitmap(file, maxLongEdge, {
      createBitmap,
      createCanvas: deps.createCanvas ?? defaultCreateCanvas,
      readDimensions: deps.readDimensions ?? readImageDimensions,
    });
  } catch (error) {
    if (isUnsupportedBitmapApiError(error)) {
      return fallbackCompress(file, maxLongEdge);
    }
    throw error;
  }
}

/**
 * Downscales and compresses a single allowed image file memory-efficiently:
 * - Primary attempt at 1600px long edge (single JPEG pass, no re-compression loop)
 * - Retries once at 1200px if the compressed output exceeds 5 MB or fails with a memory error
 * - If the 1200px retry also fails with a memory error and the original is <= 5 MB,
 *   returns the original unprocessed
 * - Otherwise returns a user-friendly message (never raw browser errors)
 */
export async function prepareImageFile(
  file: File,
  deps: ImageProcessorDeps = {},
): Promise<PreparedImageResult> {
  const canFallbackToOriginal = file.size <= MAX_UPLOAD_BYTES;

  const fallbackAfterMemoryFailure = (): PreparedImageResult => {
    if (canFallbackToOriginal) {
      return { blob: file, mimeType: file.type, usedOriginal: true };
    }
    return { error: LOW_MEMORY_ERROR_MESSAGE };
  };

  try {
    const first = await compressOnce(file, PRIMARY_LONG_EDGE, deps);
    if (first.blob.size <= MAX_UPLOAD_BYTES) {
      return { blob: first.blob, mimeType: first.mimeType, usedOriginal: false };
    }

    // Still above 5 MB: retry once at 1200px long edge (no iterative loop).
    try {
      const retry = await compressOnce(file, FALLBACK_LONG_EDGE, deps);
      if (retry.blob.size <= MAX_UPLOAD_BYTES) {
        return { blob: retry.blob, mimeType: retry.mimeType, usedOriginal: false };
      }
      if (canFallbackToOriginal) {
        return { blob: file, mimeType: file.type, usedOriginal: true };
      }
      return {
        error: `"${file.name}" is still too large after optimizing. Please choose a smaller image.`,
      };
    } catch (retryError) {
      if (isMemoryError(retryError)) {
        return fallbackAfterMemoryFailure();
      }
      return { error: `We couldn't optimize "${file.name}". Please try another image.` };
    }
  } catch (error) {
    if (!isMemoryError(error)) {
      return { error: `We couldn't optimize "${file.name}". Please try another image.` };
    }

    // Memory error at 1600px: retry once at 1200px.
    try {
      const retry = await compressOnce(file, FALLBACK_LONG_EDGE, deps);
      if (retry.blob.size <= MAX_UPLOAD_BYTES) {
        return { blob: retry.blob, mimeType: retry.mimeType, usedOriginal: false };
      }
      if (canFallbackToOriginal) {
        return { blob: file, mimeType: file.type, usedOriginal: true };
      }
      return {
        error: `"${file.name}" is still too large after optimizing. Please choose a smaller image.`,
      };
    } catch {
      return fallbackAfterMemoryFailure();
    }
  }
}
