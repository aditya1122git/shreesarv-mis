import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config/index.js';
import { fail } from './helpers.js';
export function saveFile(file, {
  photo = false
} = {}) {
  if (!file) throw fail(400, 'Choose a file to upload.');
  const b = file.buffer;
  const jpg = b[0] === 255 && b[1] === 216 && b[2] === 255;
  const png = b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const pdf = b.subarray(0, 5).toString() === '%PDF-';
  const mp4 = b.subarray(4, 8).toString() === 'ftyp';
  const webm = b.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]));
  const types = jpg ? ['jpg', 'image/jpeg'] : png ? ['png', 'image/png'] : pdf ? ['pdf', 'application/pdf'] : mp4 ? ['mp4', 'video/mp4'] : webm ? ['webm', 'video/webm'] : null;
  if (!types || photo && !jpg && !png) throw fail(400, photo ? 'Upload a valid JPEG or PNG image.' : 'Supported files: JPEG, PNG, PDF, MP4 or WebM.');
  if (photo && file.size > 5 * 1024 * 1024) throw fail(400, 'Photos must be smaller than 5 MB.');
  fs.mkdirSync(config.uploadDir, {
    recursive: true
  });
  const name = `${crypto.randomUUID()}.${types[0]}`;
  fs.writeFileSync(path.join(config.uploadDir, name), b, {
    flag: 'wx'
  });
  return {
    file: name,
    name: path.basename(file.originalname).slice(0, 180),
    mime: types[1],
    size: file.size
  };
}
export function sendFile(res, file, name) {
  if (!file || !/^[a-f\d-]+\.(jpg|png|pdf|mp4|webm)$/.test(file)) throw fail(404, 'File not found.');
  res.set('Cache-Control', 'private, no-store');
  res.set('Content-Security-Policy', "default-src 'none'");
  return res.download(path.join(config.uploadDir, file), name || file);
}
export function sendPrivateImage(res, file, {
  download = false
} = {}) {
  if (!file || !/^[a-f\d-]+\.(jpg|png)$/.test(file)) throw fail(404, 'Photo not found.');
  res.set('Cache-Control', 'private, no-store, max-age=0');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  res.set('Content-Disposition', (download ? 'attachment' : 'inline') + '; filename="attendance-selfie.' + file.split('.').pop() + '"');
  return res.sendFile(file, {
    root: config.uploadDir,
    dotfiles: 'deny',
    cacheControl: false
  });
}
export async function removePrivateFile(file) {
  if (!file) return;
  if (!/^[a-f\d-]+\.(jpg|png|pdf|mp4|webm)$/.test(file)) throw fail(400, 'Invalid private file reference.');
  const base = path.resolve(config.uploadDir),
    target = path.resolve(base, file);
  if (!target.startsWith(base + path.sep)) throw fail(400, 'Invalid private file path.');
  try {
    await fs.promises.unlink(target);
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}
