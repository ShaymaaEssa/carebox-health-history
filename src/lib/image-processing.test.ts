import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildBitmapResizeOptions,
  FALLBACK_LONG_EDGE,
  isMemoryError,
  JPEG_QUALITY,
  LOW_MEMORY_ERROR_MESSAGE,
  MAX_UPLOAD_BYTES,
  prepareImageFile,
  PRIMARY_LONG_EDGE,
  readImageDimensions,
  type CanvasLike,
} from "./image-processing";

function makePngBytes(width: number, height: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(24);
  const view = new DataView(buf);
  view.setUint32(0, 0x89504e47, false);
  view.setUint32(4, 0x0d0a1a0a, false);
  view.setUint32(8, 13, false);
  view.setUint32(12, 0x49484452, false); // IHDR
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return new Uint8Array(buf);
}

function makeWebpVp8xBytes(width: number, height: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(30);
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  view.setUint32(0, 0x52494646, false); // RIFF
  view.setUint32(4, 22, true);
  view.setUint32(8, 0x57454250, false); // WEBP
  view.setUint32(12, 0x56503858, false); // VP8X
  view.setUint32(16, 10, true);
  const w = width - 1;
  const h = height - 1;
  bytes[24] = w & 0xff;
  bytes[25] = (w >> 8) & 0xff;
  bytes[26] = (w >> 16) & 0xff;
  bytes[27] = h & 0xff;
  bytes[28] = (h >> 8) & 0xff;
  bytes[29] = (h >> 16) & 0xff;
  return bytes;
}

function makeJpegBytes(
  width: number,
  height: number,
  options?: { orientation?: number; paddingSegmentBytes?: number },
): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];

  if (options?.orientation !== undefined) {
    // APP1 EXIF with a single IFD0 Orientation tag (little-endian TIFF).
    const exif = new Uint8Array(32);
    const view = new DataView(exif.buffer);
    exif[0] = 0xff;
    exif[1] = 0xe1;
    view.setUint16(2, 30, false); // segment length including length field
    view.setUint32(4, 0x45786966, false); // "Exif"
    view.setUint16(8, 0x0000, false);
    // TIFF header starts at byte 10
    view.setUint16(10, 0x4949, false); // "II" little-endian
    view.setUint16(12, 42, true);
    view.setUint32(14, 8, true); // IFD0 offset from TIFF start
    // IFD0 at byte 18
    view.setUint16(18, 1, true); // 1 entry
    view.setUint16(20, 0x0112, true); // Orientation tag
    view.setUint16(22, 3, true); // SHORT
    view.setUint32(24, 1, true); // count
    view.setUint16(28, options.orientation, true);
    parts.push(exif);
  }

  if (options?.paddingSegmentBytes) {
    // Split across APP2 chunks (max 65533 payload each) to exceed the initial 128 KB slice.
    let remaining = options.paddingSegmentBytes;
    while (remaining > 0) {
      const payload = Math.min(remaining, 60000);
      const seg = new Uint8Array(2 + 2 + payload);
      const view = new DataView(seg.buffer);
      seg[0] = 0xff;
      seg[1] = 0xe2;
      view.setUint16(2, payload + 2, false);
      parts.push(seg);
      remaining -= payload;
    }
  }

  // SOF0 marker
  const sof = new Uint8Array(11);
  const sofView = new DataView(sof.buffer);
  sof[0] = 0xff;
  sof[1] = 0xc0;
  sofView.setUint16(2, 9, false);
  sof[4] = 8; // precision
  sofView.setUint16(5, height, false);
  sofView.setUint16(7, width, false);
  sof[9] = 3; // components
  parts.push(sof);

  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function makeFakeFile(size: number, type = "image/jpeg", name = "photo.jpg"): File {
  // Use a lightweight File backed by a tiny blob with an overridden size for large-size tests.
  const file = new File([new Uint8Array([0xff, 0xd8])], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function makeBlobOfSize(size: number, type = "image/jpeg"): Blob {
  const blob = new Blob(["x"], { type });
  Object.defineProperty(blob, "size", { value: size });
  return blob;
}

describe("readImageDimensions", () => {
  it("reads PNG dimensions from header bytes", async () => {
    const file = new File([makePngBytes(2400, 3200)], "scan.png", { type: "image/png" });
    assert.deepEqual(await readImageDimensions(file), { width: 2400, height: 3200 });
  });

  it("reads WebP VP8X dimensions from header bytes", async () => {
    const file = new File([makeWebpVp8xBytes(4032, 3024)], "scan.webp", { type: "image/webp" });
    assert.deepEqual(await readImageDimensions(file), { width: 4032, height: 3024 });
  });

  it("reads JPEG dimensions and swaps them when EXIF orientation rotates 90 degrees", async () => {
    const landscape = new File([makeJpegBytes(4000, 3000)], "landscape.jpg", {
      type: "image/jpeg",
    });
    assert.deepEqual(await readImageDimensions(landscape), { width: 4000, height: 3000 });

    const rotatedPortrait = new File(
      [makeJpegBytes(4000, 3000, { orientation: 6 })],
      "portrait.jpg",
      { type: "image/jpeg" },
    );
    assert.deepEqual(await readImageDimensions(rotatedPortrait), { width: 3000, height: 4000 });
  });

  it("reads JPEG dimensions even when large APP segments push SOF past 128 KB", async () => {
    const file = new File(
      [makeJpegBytes(4080, 3072, { orientation: 6, paddingSegmentBytes: 180000 })],
      "pixel-hdr.jpg",
      { type: "image/jpeg" },
    );
    assert.deepEqual(await readImageDimensions(file), { width: 3072, height: 4080 });
  });
});

describe("buildBitmapResizeOptions", () => {
  it("resizes by width for landscape images and by height for portrait images", () => {
    assert.deepEqual(buildBitmapResizeOptions({ width: 4000, height: 3000 }, 1600), {
      resizeWidth: 1600,
      resizeQuality: "medium",
      imageOrientation: "from-image",
    });
    assert.deepEqual(buildBitmapResizeOptions({ width: 3000, height: 4000 }, 1600), {
      resizeHeight: 1600,
      resizeQuality: "medium",
      imageOrientation: "from-image",
    });
  });

  it("avoids upscaling images already within the long-edge limit", () => {
    assert.deepEqual(buildBitmapResizeOptions({ width: 900, height: 1200 }, 1600), {
      imageOrientation: "from-image",
    });
  });
});

describe("isMemoryError", () => {
  it("recognizes Android low-memory errors, RangeError, and QuotaExceededError", () => {
    assert.equal(
      isMemoryError(new Error("Unable to complete previous operation due to low memory")),
      true,
    );
    assert.equal(isMemoryError(new RangeError("Array buffer allocation failed")), true);
    assert.equal(isMemoryError({ name: "QuotaExceededError", message: "Quota exceeded" }), true);
    assert.equal(isMemoryError(new Error("Corrupt header")), false);
  });
});

describe("prepareImageFile", () => {
  it("uses createImageBitmap, exports JPEG once at 0.8 quality, closes bitmap, and clears canvas", async () => {
    const events: string[] = [];
    let bitmapOptionsSeen: ImageBitmapOptions | undefined;
    let toBlobArgs: { type?: string | undefined; quality?: number | undefined } = {};
    let canvasRef: CanvasLike | null = null;

    const file = makeFakeFile(8 * 1024 * 1024, "image/png", "rx.png");
    const result = await prepareImageFile(file, {
      readDimensions: async () => ({ width: 3000, height: 4000 }),
      createBitmap: async (_blob, options) => {
        bitmapOptionsSeen = options;
        return {
          width: 1200,
          height: 1600,
          close: () => {
            events.push("bitmap.close");
          },
        } as ImageBitmap;
      },
      createCanvas: () => {
        const canvas: CanvasLike = {
          width: 0,
          height: 0,
          getContext: () => ({
            fillStyle: "",
            fillRect: () => {
              events.push("ctx.fillRect");
            },
            drawImage: (_img, _dx, _dy, dw, dh) => {
              events.push(`ctx.drawImage:${dw}x${dh}`);
            },
          }),
          toBlob: (cb, type, quality) => {
            events.push("canvas.toBlob");
            toBlobArgs = { type, quality };
            cb(makeBlobOfSize(320_000, "image/jpeg"));
          },
        };
        canvasRef = canvas;
        return canvas;
      },
    });

    assert.equal(result.error, undefined);
    assert.equal(result.mimeType, "image/jpeg");
    assert.equal(result.usedOriginal, false);
    assert.equal(result.blob?.size, 320_000);
    assert.deepEqual(bitmapOptionsSeen, {
      resizeHeight: PRIMARY_LONG_EDGE,
      resizeQuality: "medium",
      imageOrientation: "from-image",
    });
    assert.deepEqual(toBlobArgs, { type: "image/jpeg", quality: JPEG_QUALITY });
    assert.deepEqual(events, [
      "ctx.fillRect",
      "ctx.drawImage:1200x1600",
      "bitmap.close",
      "canvas.toBlob",
    ]);
    assert.equal((canvasRef as CanvasLike | null)?.width, 0);
    assert.equal((canvasRef as CanvasLike | null)?.height, 0);
  });

  it("retries once at 1200px when the 1600px result exceeds 5 MB (without an iterative loop)", async () => {
    const requestedEdges: number[] = [];
    const file = makeFakeFile(12 * 1024 * 1024, "image/jpeg", "huge.jpg");

    const result = await prepareImageFile(file, {
      readDimensions: async () => ({ width: 5000, height: 4000 }),
      createBitmap: async (_blob, options) => {
        const edge = options?.resizeWidth ?? options?.resizeHeight ?? 0;
        requestedEdges.push(edge);
        return {
          width: edge,
          height: Math.round(edge * 0.8),
          close: () => {},
        } as ImageBitmap;
      },
      createCanvas: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: "",
          fillRect: () => {},
          drawImage: () => {},
        }),
        toBlob: (cb) => {
          const size = requestedEdges.length === 1 ? MAX_UPLOAD_BYTES + 1024 : 2 * 1024 * 1024;
          cb(makeBlobOfSize(size, "image/jpeg"));
        },
      }),
    });

    assert.deepEqual(requestedEdges, [PRIMARY_LONG_EDGE, FALLBACK_LONG_EDGE]);
    assert.equal(result.error, undefined);
    assert.equal(result.usedOriginal, false);
    assert.equal(result.blob?.size, 2 * 1024 * 1024);
  });

  it("retries once at 1200px on memory error and succeeds when 1200px works", async () => {
    const requestedEdges: number[] = [];
    const file = makeFakeFile(10 * 1024 * 1024, "image/jpeg", "camera.jpg");

    const result = await prepareImageFile(file, {
      readDimensions: async () => ({ width: 4000, height: 3000 }),
      createBitmap: async (_blob, options) => {
        const edge = options?.resizeWidth ?? options?.resizeHeight ?? 0;
        requestedEdges.push(edge);
        if (edge === PRIMARY_LONG_EDGE) {
          throw new Error("Unable to complete previous operation due to low memory");
        }
        return { width: 1200, height: 900, close: () => {} } as ImageBitmap;
      },
      createCanvas: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ fillStyle: "", fillRect: () => {}, drawImage: () => {} }),
        toBlob: (cb) => cb(makeBlobOfSize(450_000, "image/jpeg")),
      }),
    });

    assert.deepEqual(requestedEdges, [PRIMARY_LONG_EDGE, FALLBACK_LONG_EDGE]);
    assert.equal(result.error, undefined);
    assert.equal(result.usedOriginal, false);
    assert.equal(result.blob?.size, 450_000);
  });

  it("uploads original unprocessed when both 1600px and 1200px fail with memory errors and original is <= 5 MB", async () => {
    const requestedEdges: number[] = [];
    const file = makeFakeFile(3 * 1024 * 1024, "image/png", "small-scan.png");

    const result = await prepareImageFile(file, {
      readDimensions: async () => ({ width: 3000, height: 2000 }),
      createBitmap: async (_blob, options) => {
        requestedEdges.push(options?.resizeWidth ?? options?.resizeHeight ?? 0);
        throw new Error("Unable to complete previous operation due to low memory");
      },
      createCanvas: () => ({
        width: 0,
        height: 0,
        getContext: () => null,
        toBlob: (cb) => cb(null),
      }),
    });

    assert.deepEqual(requestedEdges, [PRIMARY_LONG_EDGE, FALLBACK_LONG_EDGE]);
    assert.equal(result.error, undefined);
    assert.equal(result.usedOriginal, true);
    assert.equal(result.blob, file);
    assert.equal(result.mimeType, "image/png");
  });

  it("shows the exact friendly low-memory error when both attempts fail and original exceeds 5 MB", async () => {
    const file = makeFakeFile(8 * 1024 * 1024, "image/jpeg", "big-camera.jpg");

    const result = await prepareImageFile(file, {
      readDimensions: async () => ({ width: 6000, height: 4000 }),
      createBitmap: async () => {
        throw new Error("Unable to complete previous operation due to low memory");
      },
      createCanvas: () => ({
        width: 0,
        height: 0,
        getContext: () => null,
        toBlob: (cb) => cb(null),
      }),
    });

    assert.equal(result.blob, undefined);
    assert.equal(result.error, LOW_MEMORY_ERROR_MESSAGE);
  });

  it("clears canvas and treats null toBlob as a memory error with 1200px retry", async () => {
    let closedCount = 0;
    const canvases: CanvasLike[] = [];
    const file = makeFakeFile(7 * 1024 * 1024, "image/jpeg", "oom-blob.jpg");

    const result = await prepareImageFile(file, {
      readDimensions: async () => ({ width: 4000, height: 3000 }),
      createBitmap: async (_blob, options) => {
        const edge = options?.resizeWidth ?? 1200;
        return {
          width: edge,
          height: Math.round(edge * 0.75),
          close: () => {
            closedCount += 1;
          },
        } as ImageBitmap;
      },
      createCanvas: () => {
        const canvas: CanvasLike = {
          width: 0,
          height: 0,
          getContext: () => ({ fillStyle: "", fillRect: () => {}, drawImage: () => {} }),
          toBlob: (cb) => cb(null),
        };
        canvases.push(canvas);
        return canvas;
      },
    });

    assert.equal(closedCount, 2);
    assert.equal(canvases.length, 2);
    assert.equal(canvases[0]?.width, 0);
    assert.equal(canvases[0]?.height, 0);
    assert.equal(canvases[1]?.width, 0);
    assert.equal(canvases[1]?.height, 0);
    assert.equal(result.error, LOW_MEMORY_ERROR_MESSAGE);
  });

  it("falls back to fallbackCompress when createImageBitmap options are unsupported", async () => {
    const fallbackEdges: number[] = [];
    const file = makeFakeFile(6 * 1024 * 1024, "image/jpeg", "legacy.jpg");

    const result = await prepareImageFile(file, {
      readDimensions: async () => ({ width: 4000, height: 3000 }),
      createBitmap: async () => {
        throw new TypeError("Failed to execute 'createImageBitmap': options not supported");
      },
      createCanvas: () => ({
        width: 0,
        height: 0,
        getContext: () => null,
        toBlob: (cb) => cb(null),
      }),
      fallbackCompress: async (_f, maxLongEdge) => {
        fallbackEdges.push(maxLongEdge);
        return { blob: makeBlobOfSize(500_000, "image/jpeg"), mimeType: "image/jpeg" };
      },
    });

    assert.deepEqual(fallbackEdges, [PRIMARY_LONG_EDGE]);
    assert.equal(result.error, undefined);
    assert.equal(result.usedOriginal, false);
    assert.equal(result.blob?.size, 500_000);
  });
});
