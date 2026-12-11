import express, { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { protect, restrictTo } from '../middlewares/auth.middleware';
import { documentUpload } from '../middlewares/upload.middleware';
import {
  uploadDocument,
  getDocuments,
  getDocumentById,
  downloadDocument,
  deleteDocument,
} from '../controllers/document.controller';

const router = express.Router();

const handleDocumentUpload = (req: Request, res: Response, next: NextFunction) => {
  documentUpload.single('file')(req, res, (err: any) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({
        status: 'error',
        message: 'File size must not exceed 10 MB',
        errors: { file: 'File size must not exceed 10 MB' },
      });
      return;
    }
    res.status(err.statusCode || 400).json({
      status: 'error',
      message: err.message || 'Invalid file upload',
      errors: { file: err.message || 'Invalid file upload' },
    });
  });
};

// All document routes require authentication
router.use(protect);

// Candidates are completely blocked from document routes
router.use(restrictTo('SuperAdmin', 'HRAdmin', 'Manager', 'Employee'));

router
  .route('/')
  .post(handleDocumentUpload, uploadDocument)
  .get(getDocuments);

router
  .route('/:id')
  .get(getDocumentById)
  .delete(deleteDocument);

router
  .route('/:id/download')
  .get(downloadDocument);

export default router;
