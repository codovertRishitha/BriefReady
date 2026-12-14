import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { MAX_UPLOAD_SIZE_BYTES } from '../services/documentParserService';
import { AppError } from '../utils/errors';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_SIZE_BYTES,
    files: 1,
    fields: 5,
  },
});

export function handleSingleDocumentUpload(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  upload.single('document')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError(
            `File exceeds the maximum allowed size of ${Math.round(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024))} MB.`,
            413,
            'FILE_TOO_LARGE'
          )
        );
        return;
      }
      next(new AppError('Invalid file upload request.', 400, 'INVALID_UPLOAD'));
      return;
    }

    next(new AppError('Could not process uploaded file.', 400, 'INVALID_UPLOAD'));
  });
}
