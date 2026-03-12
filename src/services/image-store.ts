// src/services/image-store.ts
import { appDataDir } from "@tauri-apps/api/path";
import { copyFile, mkdir, writeFile } from "@tauri-apps/plugin-fs";
import { nanoid } from "nanoid";

const ALLOWED_EXTS = ["jpg", "jpeg", "png", "webp", "heic", "gif"];

export async function saveImageLocally(sourcePath: string): Promise<string> {
  const dir = `${await appDataDir()}/images`;
  await mkdir(dir, { recursive: true });
  const ext = sourcePath.split(".").pop()?.toLowerCase() ?? "jpg";
  if (!ALLOWED_EXTS.includes(ext)) {
    throw new Error(`Unsupported image format: .${ext}`);
  }
  const destPath = `${dir}/${nanoid()}.${ext}`;
  await copyFile(sourcePath, destPath);
  return destPath;
}

/** Save a Blob (e.g. from clipboard paste) to local app storage. */
export async function saveBlobLocally(blob: Blob): Promise<string> {
  const dir = `${await appDataDir()}/images`;
  await mkdir(dir, { recursive: true });
  const ext = blob.type === "image/png" ? "png" : "jpg";
  const destPath = `${dir}/${nanoid()}.${ext}`;
  const arrayBuffer = await blob.arrayBuffer();
  await writeFile(destPath, new Uint8Array(arrayBuffer));
  return destPath;
}

export async function generateThumbnail(imagePath: string): Promise<string> {
  return generateThumbnailFromBlob(await pathToBlob(imagePath));
}

export async function generateThumbnailFromBlob(blob: Blob): Promise<string> {
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const size = 80;
      const ratio = Math.min(size / img.width, size / img.height);
      canvas.width = Math.round(img.width * ratio);
      canvas.height = Math.round(img.height * ratio);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.7));
    };
    img.onerror = () => reject(new Error("Failed to decode image for thumbnail"));
    img.src = url;
  });
}

async function pathToBlob(imagePath: string): Promise<Blob> {
  const { readFile } = await import("@tauri-apps/plugin-fs");
  const bytes = await readFile(imagePath);
  return new Blob([new Uint8Array(bytes)]);
}
