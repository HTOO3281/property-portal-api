import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { badRequest } from './errors.js';
import { toThumbUrl } from './serializers.js';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
export const MAX_LISTING_IMAGES = 10;

export const uploadImagesMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: MAX_LISTING_IMAGES,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(badRequest('Only jpg, png, and webp images are allowed', [{ path: 'images', message: `Unsupported type: ${file.mimetype}` }]));
      return;
    }
    cb(null, true);
  },
}).array('images[]', MAX_LISTING_IMAGES);

export async function ensureUploadDir(): Promise<void> {
  await fs.mkdir(env.uploadDirAbs, { recursive: true });
}

export async function saveListingImageFile(listingId: string, buffer: Buffer): Promise<string> {
  await ensureUploadDir();
  const baseName = `${listingId}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  const fullFilename = `${baseName}.webp`;
  const thumbFilename = `${baseName}_thumb.webp`;

  const fullPath = path.join(env.uploadDirAbs, fullFilename);
  const thumbPath = path.join(env.uploadDirAbs, thumbFilename);

  await sharp(buffer)
    .rotate()
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toFile(fullPath);

  await sharp(buffer)
    .rotate()
    .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 75 })
    .toFile(thumbPath);

  return `/uploads/${fullFilename}`;
}

export async function deleteListingImageFiles(url: string): Promise<void> {
  const filename = path.basename(url);
  const thumbFilename = path.basename(toThumbUrl(url));
  await Promise.all([
    fs.unlink(path.join(env.uploadDirAbs, filename)).catch(() => undefined),
    fs.unlink(path.join(env.uploadDirAbs, thumbFilename)).catch(() => undefined),
  ]);
}
