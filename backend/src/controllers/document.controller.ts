import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { DocumentModel } from '../models/document.model';
import { Department } from '../models/department.model';
import { User } from '../models/user.model';
import { AppError } from '../utils/error';
import fs from 'fs';
import path from 'path';

const MAX_DOCUMENT_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const ALLOWED_DOCUMENT_CATEGORIES = [
  'Company Policy',
  'HR Policy',
  'Employee Handbook',
  'Leave Policy',
  'Attendance Policy',
  'Salary Policy',
  'Other Company Documents',
  'Resume',
  'ID Proof',
  'Education Certificate',
  'Experience Certificate',
  'Training Certificate',
  'Other Personal Documents',
];

const ALLOWED_FILE_MIMES: Record<string, string[]> = {
  '.pdf': ['application/pdf'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png'],
};

const cleanupUploadedFile = (file?: Express.Multer.File) => {
  if (file?.path && fs.existsSync(file.path)) {
    fs.unlinkSync(file.path);
  }
};

const validateDocumentNameInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Document name is required', normalized: '' };
  }

  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Document name cannot be empty or contain only spaces'
          : 'Document name is required',
      normalized: '',
    };
  }

  const normalized = value.trim().replace(/\s+/g, ' ');

  if (!/[A-Za-z]/.test(normalized)) {
    return {
      error: /^\d+$/.test(normalized)
        ? 'Document name cannot contain numbers only; it must include at least one letter'
        : 'Document name must contain at least one alphabetic character',
      normalized,
    };
  }

  if (normalized.length < 2) {
    return { error: 'Document name must be at least 2 characters', normalized };
  }

  if (normalized.length > 100) {
    return { error: 'Document name cannot exceed 100 characters', normalized };
  }

  return { normalized };
};

const validateDocumentDescriptionInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: '' };
  }
  if (typeof value !== 'string') {
    return { error: 'Description must be a valid text value', normalized: '' };
  }

  if (value.trim().length === 0) {
    return { error: 'Description cannot contain only spaces', normalized: '' };
  }

  const normalized = value.trim().replace(/\s+/g, ' ');

  if (!/[A-Za-z]/.test(normalized)) {
    if (/^-\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Description cannot be a negative number and must contain at least one alphabetic character',
        normalized,
      };
    }
    if (/^\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Description cannot contain numbers only and must contain at least one alphabetic character',
        normalized,
      };
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return {
        error:
          'Description cannot contain special characters alone and must contain at least one alphabetic character',
        normalized,
      };
    }
    return {
      error: 'Description must contain at least one alphabetic character',
      normalized,
    };
  }

  if (normalized.length > 500) {
    return { error: 'Description cannot exceed 500 characters', normalized };
  }

  return { normalized };
};

const validateUploadedDocumentFile = (file: Express.Multer.File): string | null => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ext || !ALLOWED_FILE_MIMES[ext]) {
    return 'Unsupported file type. Only PDF, DOCX, XLSX, JPG, and PNG files are allowed.';
  }

  if (!ALLOWED_FILE_MIMES[ext].includes(file.mimetype)) {
    return 'File MIME type does not match the allowed file extensions (PDF, DOCX, XLSX, JPG, PNG).';
  }

  if (file.size <= 0) {
    return 'Uploaded file is empty or corrupted.';
  }

  if (file.size > MAX_DOCUMENT_FILE_SIZE) {
    return 'File size must not exceed 10 MB.';
  }

  if (file.path && fs.existsSync(file.path)) {
    const buffer = fs.readFileSync(file.path);
    if (buffer.length === 0) {
      return 'Uploaded file is empty or corrupted.';
    }

    if (ext === '.pdf') {
      if (buffer.length < 5 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        return 'Invalid or corrupted PDF file.';
      }
    } else if (ext === '.png') {
      const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      if (buffer.length < 8 || !buffer.subarray(0, 8).equals(pngSig)) {
        return 'Invalid or corrupted PNG file.';
      }
    } else if (ext === '.jpg' || ext === '.jpeg') {
      if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
        return 'Invalid or corrupted JPG file.';
      }
    } else if (ext === '.docx' || ext === '.xlsx') {
      const isZip =
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
        (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08);
      if (!isZip) {
        return `Invalid or corrupted ${ext.slice(1).toUpperCase()} file.`;
      }
      if (ext === '.docx' && !buffer.includes(Buffer.from('word/'))) {
        return 'Invalid or corrupted DOCX file.';
      }
      if (ext === '.xlsx' && !buffer.includes(Buffer.from('xl/'))) {
        return 'Invalid or corrupted XLSX file.';
      }
    }
  }

  return null;
};

const parseTargetUsers = (raw: unknown): string[] | null => {
  if (raw === undefined || raw === null || raw === '') return [];
  if (Array.isArray(raw)) {
    return raw.every((v) => typeof v === 'string') ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) && parsed.every((v) => typeof v === 'string') ? parsed : null;
      } catch {
        return null;
      }
    }
    return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return null;
};

export const uploadDocument = async (req: Request, res: Response) => {
  try {
    const { name, description, category, visibility, departmentId, targetUsers } = req.body;

    let certificateMetadata;
    if (req.body.certificateMetadata) {
      try {
        certificateMetadata = typeof req.body.certificateMetadata === 'string'
          ? JSON.parse(req.body.certificateMetadata)
          : req.body.certificateMetadata;
      } catch {
        cleanupUploadedFile(req.file);
        res.status(400).json({
          status: 'error',
          message: 'Invalid certificate metadata format',
        });
        return;
      }
    }

    const errors: Record<string, string> = {};

    const nameResult = validateDocumentNameInput(name);
    if (nameResult.error) {
      errors.name = nameResult.error;
    }

    const descResult = validateDocumentDescriptionInput(description);
    if (descResult.error) {
      errors.description = descResult.error;
    }

    if (!category || typeof category !== 'string' || !category.trim()) {
      errors.category = 'Please select a category';
    } else if (!ALLOWED_DOCUMENT_CATEGORIES.includes(category)) {
      errors.category = 'Invalid category selected';
    }

    const isAdmin = req.user.role === 'HRAdmin' || req.user.role === 'SuperAdmin';
    const allowedVisibilities = isAdmin ? ['Company', 'Team'] : ['Private', 'Company', 'Team'];
    if (!visibility || typeof visibility !== 'string') {
      errors.visibility = 'Visibility is required';
    } else if (!allowedVisibilities.includes(visibility)) {
      errors.visibility = isAdmin
        ? 'Visibility must be Company (All Employees) or Team / Specific'
        : 'Invalid visibility selected';
    }

    let validDepartmentId: string | undefined = undefined;
    let validTargetUsers: string[] = [];

    if (visibility === 'Team') {
      if (departmentId !== undefined && departmentId !== null && departmentId !== '') {
        if (typeof departmentId !== 'string' || !mongoose.Types.ObjectId.isValid(departmentId)) {
          errors.teamSelection = 'Invalid team/department selected';
        } else {
          const dept = await Department.findById(departmentId).select('_id');
          if (!dept) {
            errors.teamSelection = 'Selected team/department does not exist';
          } else {
            validDepartmentId = departmentId;
          }
        }
      }

      const parsedUsers = parseTargetUsers(targetUsers);
      if (parsedUsers === null) {
        errors.teamSelection = 'Invalid specific users format';
      } else if (parsedUsers.length > 0) {
        const uniqueIds = [...new Set(parsedUsers)];
        if (!uniqueIds.every((id) => mongoose.Types.ObjectId.isValid(id))) {
          errors.teamSelection = 'Invalid specific user selected';
        } else {
          const usersCount = await User.countDocuments({
            _id: { $in: uniqueIds },
            status: 'Active',
          });
          if (usersCount !== uniqueIds.length) {
            errors.teamSelection = 'One or more selected users are invalid or inactive';
          } else {
            validTargetUsers = uniqueIds;
          }
        }
      }

      if (!errors.teamSelection && !validDepartmentId && validTargetUsers.length === 0) {
        errors.teamSelection = 'Please select a team or at least one specific user';
      }
    }

    const isCertificate = ['Education Certificate', 'Experience Certificate', 'Training Certificate'].includes(category);
    const hasCertificateUrl = Boolean(isCertificate && certificateMetadata && certificateMetadata.certificateUrl);

    if (!req.file && !hasCertificateUrl) {
      errors.file = 'Please select a file to upload';
    } else if (req.file) {
      const fileErr = validateUploadedDocumentFile(req.file);
      if (fileErr) {
        errors.file = fileErr;
      }
    }

    if (Object.keys(errors).length > 0) {
      cleanupUploadedFile(req.file);
      res.status(400).json({
        status: 'error',
        message: Object.values(errors)[0],
        errors,
      });
      return;
    }

    // Determine ownerId
    let ownerId = null;
    if (visibility === 'Private') {
      ownerId = req.user._id;
    }

    const newDocument = await DocumentModel.create({
      name: nameResult.normalized,
      description: descResult.normalized,
      category,
      fileUrl: req.file ? req.file.path : undefined,
      fileName: req.file ? req.file.originalname : undefined,
      fileType: req.file ? req.file.mimetype : undefined,
      fileSize: req.file ? req.file.size : undefined,
      certificateMetadata,
      uploadedBy: req.user._id,
      ownerId,
      departmentId: visibility === 'Team' ? validDepartmentId : undefined,
      targetUsers: visibility === 'Team' ? validTargetUsers : [],
      visibility,
    });

    res.status(201).json({
      status: 'success',
      message: 'Document uploaded successfully',
      data: {
        document: newDocument,
      },
    });
  } catch (error: any) {
    cleanupUploadedFile(req.file);
    res.status(error.statusCode || 500).json({
      status: 'error',
      message: error.message,
    });
  }
};

export const getDocuments = async (req: Request, res: Response) => {
  try {
    const { category, visibility, status } = req.query;
    
    // Build query based on user role
    const query: any = {};
    
    // Apply filters if provided
    if (category) query.category = category;
    if (visibility) query.visibility = visibility;
    if (status) query.status = status;

    if (req.user.role === 'HRAdmin' || req.user.role === 'SuperAdmin') {
      // Admins can see everything matching filters
    } else if (req.user.role === 'Employee' || req.user.role === 'Manager') {
      // Regular users can see their own private documents AND company/targeted team documents
      query.$or = [
        { ownerId: req.user._id },
        { visibility: 'Company' },
        { visibility: 'Team', targetUsers: req.user._id },
      ];
      if (req.user.departmentId) {
        query.$or.push({ visibility: 'Team', departmentId: req.user.departmentId });
      }
      if (req.user.role === 'Manager') {
        query.$or.push({
          visibility: 'Team',
          departmentId: { $exists: false },
          $or: [{ targetUsers: { $exists: false } }, { targetUsers: { $size: 0 } }],
        });
      }
    } else {
      throw new AppError('Unauthorized access', 403);
    }

    const documents = await DocumentModel.find(query)
      .populate('uploadedBy', 'firstName lastName email')
      .populate('ownerId', 'firstName lastName email')
      .sort({ createdAt: -1 });

    res.status(200).json({
      status: 'success',
      results: documents.length,
      data: {
        documents,
      },
    });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({
      status: 'error',
      message: error.message,
    });
  }
};

export const getDocumentById = async (req: Request, res: Response) => {
  try {
    const document = await DocumentModel.findById(req.params.id)
      .populate('uploadedBy', 'firstName lastName email')
      .populate('ownerId', 'firstName lastName email');

    if (!document) {
      throw new AppError('Document not found', 404);
    }

    // Access control check
    if (req.user.role !== 'HRAdmin' && req.user.role !== 'SuperAdmin') {
      if (document.visibility === 'Private' && document.ownerId?.toString() !== req.user._id.toString()) {
        throw new AppError('You do not have permission to view this document', 403);
      }
      if (document.visibility === 'Team') {
        const isTargetedUser = document.targetUsers?.some((id) => id.toString() === req.user._id.toString());
        const isSameDepartment =
          Boolean(document.departmentId) &&
          Boolean(req.user.departmentId) &&
          document.departmentId!.toString() === req.user.departmentId.toString();
        const isLegacyManagerDoc =
          req.user.role === 'Manager' &&
          !document.departmentId &&
          (!document.targetUsers || document.targetUsers.length === 0);
        if (!isTargetedUser && !isSameDepartment && !isLegacyManagerDoc) {
          throw new AppError('You do not have permission to view this document', 403);
        }
      }
    }

    res.status(200).json({
      status: 'success',
      data: {
        document,
      },
    });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({
      status: 'error',
      message: error.message,
    });
  }
};

export const downloadDocument = async (req: Request, res: Response) => {
  try {
    const document = await DocumentModel.findById(req.params.id);

    if (!document) {
      throw new AppError('Document not found', 404);
    }

    // Access control check
    if (req.user.role !== 'HRAdmin' && req.user.role !== 'SuperAdmin') {
      if (document.visibility === 'Private' && document.ownerId?.toString() !== req.user._id.toString()) {
        throw new AppError('You do not have permission to download this document', 403);
      }
      if (document.visibility === 'Team') {
        const isTargetedUser = document.targetUsers?.some((id) => id.toString() === req.user._id.toString());
        const isSameDepartment =
          Boolean(document.departmentId) &&
          Boolean(req.user.departmentId) &&
          document.departmentId!.toString() === req.user.departmentId.toString();
        const isLegacyManagerDoc =
          req.user.role === 'Manager' &&
          !document.departmentId &&
          (!document.targetUsers || document.targetUsers.length === 0);
        if (!isTargetedUser && !isSameDepartment && !isLegacyManagerDoc) {
          throw new AppError('You do not have permission to download this document', 403);
        }
      }
    }

    if (!document.fileUrl || !fs.existsSync(document.fileUrl)) {
        throw new AppError('File not found on server', 404);
    }

    res.download(document.fileUrl, document.fileName || 'downloaded-file');
  } catch (error: any) {
    res.status(error.statusCode || 500).json({
      status: 'error',
      message: error.message,
    });
  }
};

export const deleteDocument = async (req: Request, res: Response) => {
  try {
    const document = await DocumentModel.findById(req.params.id);

    if (!document) {
      throw new AppError('Document not found', 404);
    }

    // Access control check
    if (req.user.role === 'HRAdmin' || req.user.role === 'SuperAdmin') {
        // Can delete anything
    } else {
        // Can only delete own private document
        if (document.ownerId?.toString() !== req.user._id.toString()) {
            throw new AppError('You do not have permission to delete this document', 403);
        }
    }

    // Remove file from filesystem
    if (document.fileUrl && fs.existsSync(document.fileUrl)) {
      fs.unlinkSync(document.fileUrl);
    }

    // Remove from DB
    await DocumentModel.findByIdAndDelete(req.params.id);

    res.status(204).json({
      status: 'success',
      data: null,
    });
  } catch (error: any) {
    res.status(error.statusCode || 500).json({
      status: 'error',
      message: error.message,
    });
  }
};
