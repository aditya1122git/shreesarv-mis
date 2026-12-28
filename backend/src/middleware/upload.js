import { fail } from '../utils/helpers.js';
import multer from 'multer';
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 1
  }
});

const mediaSelfie = multer({storage: multer.memoryStorage(), limits: {fileSize: 5 * 1024 * 1024, files: 1, fields: 1, fieldSize: 4096}}).single('selfie');
export function attendanceSelfieUpload(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  if (req.user.role !== 'Media Person') return next(fail(403, 'Attendance selfies are saved only for Media Persons.'));
  mediaSelfie(req, res, error => {
    if (error) return next(fail(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, error.code === 'LIMIT_FILE_SIZE' ? 'Attendance selfies must be smaller than 5 MB.' : 'Upload one attendance selfie with its GPS reading.'));
    try {
      if (Object.keys(req.body).length !== 1 || typeof req.body.gps !== 'string') throw fail(400, 'Send the GPS reading with the attendance selfie.');
      req.body = JSON.parse(req.body.gps);
    } catch { return next(fail(400, 'Invalid attendance GPS reading.')); }
    next();
  });
}
