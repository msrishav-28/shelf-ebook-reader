export const MAX_VOICE_DURATION_MS = 30_000;
export const MAX_IMAGE_EDGE_PX = 1600;

export function validateVoiceDuration(durationMs: number): void {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error("Voice note recording is empty.");
  }
  if (durationMs > MAX_VOICE_DURATION_MS) {
    throw new Error("Voice notes must be 30 seconds or shorter.");
  }
}

export function computeDownscaledDimensions(
  width: number,
  height: number,
  maxEdge = MAX_IMAGE_EDGE_PX,
): { width: number; height: number; resized: boolean } {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1, resized: false };
  }
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width, height, resized: false };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    resized: true,
  };
}

export async function downscaleImageFile(
  file: Blob,
  maxEdge = MAX_IMAGE_EDGE_PX,
): Promise<{ blob: Blob; mime: string; width: number; height: number }> {
  if (typeof createImageBitmap === "undefined" || typeof document === "undefined") {
    return {
      blob: file,
      mime: file.type || "image/jpeg",
      width: 0,
      height: 0,
    };
  }

  const bitmap = await createImageBitmap(file);
  try {
    const dims = computeDownscaledDimensions(bitmap.width, bitmap.height, maxEdge);
    if (!dims.resized && (file.type === "image/jpeg" || file.type === "image/webp")) {
      return {
        blob: file,
        mime: file.type,
        width: bitmap.width,
        height: bitmap.height,
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not process that image in this browser.");
    }
    ctx.drawImage(bitmap, 0, 0, dims.width, dims.height);

    const outBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error("Could not save the resized image."));
        },
        "image/jpeg",
        0.85,
      );
    });

    return {
      blob: outBlob,
      mime: "image/jpeg",
      width: dims.width,
      height: dims.height,
    };
  } finally {
    bitmap.close();
  }
}

export async function checkStorageQuota(
  requiredBytes: number,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return { ok: true };
  }
  try {
    const { quota, usage } = await navigator.storage.estimate();
    if (typeof quota === "number" && typeof usage === "number") {
      const remaining = quota - usage;
      const safetyBuffer = 2 * 1024 * 1024;
      if (remaining < requiredBytes + safetyBuffer) {
        return {
          ok: false,
          message:
            "Your device storage is running low. Free up space or remove old items before attaching media.",
        };
      }
    }
    return { ok: true };
  } catch {
    return { ok: true };
  }
}
