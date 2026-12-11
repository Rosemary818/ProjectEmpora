import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Designation } from '../models/designation.model';
import { Department } from '../models/department.model';
import { User } from '../models/user.model';
import { AppError } from '../utils/error';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const validateDesignationNameInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null) {
    return { error: 'Designation name is required', normalized: '' };
  }
  if (typeof value !== 'string') {
    return { error: 'Designation name must be a valid text value', normalized: '' };
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return {
      error:
        value.length > 0
          ? 'Designation name cannot be empty or contain only spaces'
          : 'Designation name is required',
      normalized: '',
    };
  }

  if (/\s{2,}/.test(trimmed)) {
    return {
      error: 'Designation name cannot contain multiple consecutive spaces',
      normalized: trimmed,
    };
  }

  if (!/^[A-Za-z0-9 -]+$/.test(trimmed)) {
    return {
      error:
        'Designation name can only contain letters, numbers, spaces, and hyphens',
      normalized: trimmed,
    };
  }

  if (!/[A-Za-z]/.test(trimmed)) {
    return {
      error: /^\d+$/.test(trimmed)
        ? 'Designation name cannot contain numbers only; it must include at least one letter'
        : 'Designation name must contain at least one alphabetic character',
      normalized: trimmed,
    };
  }

  if (/^[-]|[-]$/.test(trimmed) || /-\s*-/.test(trimmed)) {
    return {
      error: 'Hyphens must be placed appropriately within the designation name',
      normalized: trimmed,
    };
  }

  if (trimmed.length < 2) {
    return {
      error: 'Designation name must be at least 2 characters',
      normalized: trimmed,
    };
  }

  if (trimmed.length > 50) {
    return {
      error: 'Designation name cannot exceed 50 characters',
      normalized: trimmed,
    };
  }

  return { normalized: trimmed };
};

const validateDesignationCodeInput = (
  value: unknown
): { error?: string; normalized?: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: undefined };
  }
  if (typeof value !== 'string') {
    return { error: 'Designation code must be a valid text value' };
  }

  if (!/^[A-Z0-9-]+$/.test(value)) {
    if (/\s/.test(value)) {
      return { error: 'Designation code cannot contain spaces' };
    }
    if (/[a-z]/.test(value)) {
      return {
        error:
          'Designation code must use uppercase letters, numbers, and hyphens only',
      };
    }
    return {
      error:
        'Designation code can only contain uppercase letters, numbers, and hyphens',
    };
  }

  return { normalized: value };
};

const validateDescriptionInput = (
  value: unknown
): { error?: string; normalized?: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: '' };
  }
  if (typeof value !== 'string') {
    return { error: 'Description must be a valid text value' };
  }

  if (value.trim().length === 0) {
    return { error: 'Description cannot contain only spaces' };
  }

  const normalized = value.trim().replace(/\s+/g, ' ');

  if (!/[A-Za-z]/.test(normalized)) {
    if (/^-\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Description cannot be a negative number and must contain at least one alphabetic character',
      };
    }
    if (/^\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Description cannot contain numbers only and must contain at least one alphabetic character',
      };
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return {
        error:
          'Description cannot contain special characters alone and must contain at least one alphabetic character',
      };
    }
    return {
      error: 'Description must contain at least one alphabetic character',
    };
  }

  if (normalized.length > 250) {
    return { error: 'Description cannot exceed 250 characters' };
  }

  return { normalized };
};

const validateDepartmentInput = async (
  value: unknown
): Promise<{ error?: string; validId?: string }> => {
  if (value === undefined || value === null || value === '') {
    return { error: 'Department is required' };
  }
  if (typeof value !== 'string' || !mongoose.Types.ObjectId.isValid(value)) {
    return { error: 'Invalid department selected' };
  }

  const department = await Department.findById(value).select('status');
  if (!department) {
    return { error: 'Selected department does not exist' };
  }
  if (department.status !== 'Active') {
    return { error: 'Selected department must be Active' };
  }

  return { validId: value };
};

// Create new designation
export const createDesignation = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { designationName, designationCode, departmentId, description } = req.body;

    const errors: Record<string, string> = {};

    const nameResult = validateDesignationNameInput(designationName);
    if (nameResult.error) {
      errors.designationName = nameResult.error;
    }

    const codeResult = validateDesignationCodeInput(designationCode);
    if (codeResult.error) {
      errors.designationCode = codeResult.error;
    } else if (codeResult.normalized) {
      const codeExists = await Designation.findOne({
        designationCode: {
          $regex: new RegExp(`^${escapeRegex(codeResult.normalized)}$`, 'i'),
        },
      });
      if (codeExists) {
        errors.designationCode = 'Designation code already exists';
      }
    }

    const deptResult = await validateDepartmentInput(departmentId);
    if (deptResult.error) {
      errors.departmentId = deptResult.error;
    }

    if (!errors.designationName && deptResult.validId) {
      const existing = await Designation.findOne({
        designationName: {
          $regex: new RegExp(`^${escapeRegex(nameResult.normalized)}$`, 'i'),
        },
        departmentId: deptResult.validId,
      });
      if (existing) {
        errors.designationName =
          'A designation with this name already exists in the selected department';
      }
    }

    const descResult = validateDescriptionInput(description);
    if (descResult.error) {
      errors.description = descResult.error;
    }

    if (Object.keys(errors).length > 0) {
      res.status(400).json({
        success: false,
        message: Object.values(errors)[0],
        errors,
      });
      return;
    }

    const designation = await Designation.create({
      designationName: nameResult.normalized,
      designationCode: codeResult.normalized,
      departmentId: deptResult.validId,
      description: descResult.normalized,
    });

    res.status(201).json({
      success: true,
      data: designation,
      message: 'Designation created successfully',
    });
  } catch (error: any) {
    if (error.code === 11000) {
      const duplicateField = error?.keyPattern?.designationCode
        ? 'designationCode'
        : 'designationName';
      const duplicateMessage =
        duplicateField === 'designationCode'
          ? 'Designation code already exists'
          : 'A designation with this name already exists in the selected department';

      res.status(400).json({
        success: false,
        message: duplicateMessage,
        errors: { [duplicateField]: duplicateMessage },
      });
      return;
    }
    next(error);
  }
};

// Get all designations
export const getAllDesignations = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const filter: any = {};
    if (req.query.departmentId) {
      filter.departmentId = req.query.departmentId;
    }

    const designations = await Designation.find(filter)
      .populate('departmentId', 'departmentName departmentCode status')
      .sort('-createdAt');

    // Add employee count to each designation
    const designationsWithCount = await Promise.all(
      designations.map(async (desig) => {
        const employeeCount = await User.countDocuments({ designationId: desig._id });
        return {
          ...desig.toObject(),
          employeeCount
        };
      })
    );

    res.status(200).json({
      success: true,
      data: designationsWithCount,
    });
  } catch (error: any) {
    next(error);
  }
};

// Get designation by ID
export const getDesignationById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const designation = await Designation.findById(req.params.id)
      .populate('departmentId', 'departmentName departmentCode');

    if (!designation) {
      return next(new AppError('Designation not found', 404));
    }

    const employeeCount = await User.countDocuments({ designationId: designation._id });

    res.status(200).json({
      success: true,
      data: {
        ...designation.toObject(),
        employeeCount
      }
    });
  } catch (error: any) {
    next(error);
  }
};

// Update designation
export const updateDesignation = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { designationName, designationCode, departmentId, description, status } = req.body;

    const designation = await Designation.findById(req.params.id);
    if (!designation) {
      return next(new AppError('Designation not found', 404));
    }

    if (designationName && designationName !== designation.designationName) {
      const existing = await Designation.findOne({ 
        designationName: { $regex: new RegExp(`^${designationName}$`, 'i') }, 
        departmentId: departmentId || designation.departmentId 
      });
      if (existing && existing._id.toString() !== designation._id.toString()) {
        return next(new AppError('A designation with this name already exists in the selected department', 400));
      }
    }

    if (designationCode && designationCode !== designation.designationCode) {
      const codeExists = await Designation.findOne({ 
        designationCode: { $regex: new RegExp(`^${designationCode}$`, 'i') } 
      });
      if (codeExists && codeExists._id.toString() !== designation._id.toString()) {
        return next(new AppError('Designation code already in use', 400));
      }
    }

    if (designationName) designation.designationName = designationName;
    if (designationCode) designation.designationCode = designationCode;
    if (departmentId) designation.departmentId = departmentId;
    if (description !== undefined) designation.description = description;
    if (status) designation.status = status;

    await designation.save();

    res.status(200).json({
      success: true,
      data: designation,
    });
  } catch (error: any) {
    if (error.code === 11000) {
      return next(new AppError('Duplicate field value entered', 400));
    }
    next(error);
  }
};

// Toggle status (Activate/Deactivate)
export const toggleDesignationStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status } = req.body;

    if (!['Active', 'Inactive'].includes(status)) {
      return next(new AppError('Status must be Active or Inactive', 400));
    }

    const designation = await Designation.findById(req.params.id);
    if (!designation) {
      return next(new AppError('Designation not found', 404));
    }

    if (status === 'Inactive') {
      const usersCount = await User.countDocuments({ designationId: designation._id, status: 'Active' });
      if (usersCount > 0) {
        return next(new AppError(`Cannot deactivate designation because ${usersCount} active users are currently assigned to it.`, 400));
      }
    }

    designation.status = status;
    await designation.save();

    res.status(200).json({
      success: true,
      data: designation,
    });
  } catch (error: any) {
    next(error);
  }
};
