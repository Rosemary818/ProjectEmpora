import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { Department } from '../models/department.model';
import { User } from '../models/user.model';
import { Project } from '../models/project.model';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const validateDepartmentNameInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null) {
    return { error: 'Department name is required', normalized: '' };
  }
  if (typeof value !== 'string') {
    return { error: 'Department name must be a valid text value', normalized: '' };
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return {
      error:
        value.length > 0
          ? 'Department name cannot be empty or contain only spaces'
          : 'Department name is required',
      normalized: '',
    };
  }

  if (/\s{2,}/.test(trimmed)) {
    return {
      error: 'Department name cannot contain multiple consecutive spaces',
      normalized: trimmed,
    };
  }

  if (!/^[A-Za-z0-9 &-]+$/.test(trimmed)) {
    return {
      error:
        'Department name can only contain letters, numbers, spaces, hyphens, and ampersands',
      normalized: trimmed,
    };
  }

  if (!/[A-Za-z]/.test(trimmed)) {
    return {
      error: /^\d+$/.test(trimmed)
        ? 'Department name cannot contain numbers only; it must include at least one letter'
        : 'Department name must contain at least one alphabetic character',
      normalized: trimmed,
    };
  }

  if (/^[-&]|[-&]$/.test(trimmed) || /[-&]\s*[-&]/.test(trimmed)) {
    return {
      error:
        'Hyphens and ampersands must be used appropriately within the department name',
      normalized: trimmed,
    };
  }

  if (trimmed.length < 2) {
    return {
      error: 'Department name must be at least 2 characters',
      normalized: trimmed,
    };
  }

  if (trimmed.length > 50) {
    return {
      error: 'Department name cannot exceed 50 characters',
      normalized: trimmed,
    };
  }

  return { normalized: trimmed };
};

const validateDepartmentCodeInput = (
  value: unknown
): { error?: string; normalized?: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: undefined };
  }
  if (typeof value !== 'string') {
    return { error: 'Department code must be a valid text value' };
  }

  if (!/^[A-Z0-9-]+$/.test(value)) {
    if (/\s/.test(value)) {
      return { error: 'Department code cannot contain spaces' };
    }
    if (/[a-z]/.test(value)) {
      return {
        error:
          'Department code must use uppercase letters, numbers, and hyphens only',
      };
    }
    return {
      error:
        'Department code can only contain uppercase letters, numbers, and hyphens',
    };
  }

  if (value.length < 2) {
    return { error: 'Department code must be at least 2 characters' };
  }

  if (value.length > 15) {
    return { error: 'Department code cannot exceed 15 characters' };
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

const validateManagerInput = async (
  value: unknown
): Promise<{ error?: string; validId?: string }> => {
  if (value === undefined || value === null || value === '') {
    return { validId: undefined };
  }
  if (typeof value !== 'string' || !mongoose.Types.ObjectId.isValid(value)) {
    return { error: 'Invalid Department Head selected' };
  }

  const manager = await User.findById(value).select('role status');
  if (!manager) {
    return { error: 'Selected Department Head does not exist' };
  }
  if (manager.role !== 'Manager') {
    return { error: 'Selected Department Head must be a valid Manager account' };
  }
  if (manager.status !== 'Active') {
    return { error: 'Selected Department Head must be an Active user' };
  }

  return { validId: value };
};

export const getAllDepartments = async (req: Request, res: Response): Promise<void> => {
  try {
    const departments = await Department.find()
      .populate('managerId', 'firstName lastName email profileImage')
      .sort({ createdAt: -1 });

    const departmentsWithCounts = await Promise.all(
      departments.map(async (dept) => {
        const employeeCount = await User.countDocuments({
          departmentId: dept._id,
          status: 'Active'
        });

        return {
          ...dept.toObject(),
          employeeCount,
        };
      })
    );

    res.status(200).json({
      success: true,
      data: departmentsWithCounts
    });
  } catch (error) {
    console.error('Error fetching departments:', error);
    res.status(500).json({
      success: false,
      message: 'Server Error'
    });
  }
};

export const createDepartment = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      departmentName,
      departmentCode,
      description,
      managerId,
      status
    } = req.body;

    const errors: Record<string, string> = {};

    const nameResult = validateDepartmentNameInput(departmentName);
    if (nameResult.error) {
      errors.departmentName = nameResult.error;
    } else {
      const existingName = await Department.findOne({
        departmentName: {
          $regex: new RegExp(`^${escapeRegex(nameResult.normalized)}$`, 'i'),
        },
      });
      if (existingName) {
        errors.departmentName = 'Department name already exists';
      }
    }

    const codeResult = validateDepartmentCodeInput(departmentCode);
    if (codeResult.error) {
      errors.departmentCode = codeResult.error;
    } else if (codeResult.normalized) {
      const existingCode = await Department.findOne({
        departmentCode: {
          $regex: new RegExp(`^${escapeRegex(codeResult.normalized)}$`, 'i'),
        },
      });
      if (existingCode) {
        errors.departmentCode = 'Department code already exists';
      }
    }

    const descResult = validateDescriptionInput(description);
    if (descResult.error) {
      errors.description = descResult.error;
    }

    const managerResult = await validateManagerInput(managerId);
    if (managerResult.error) {
      errors.managerId = managerResult.error;
    }

    if (
      status !== undefined &&
      status !== null &&
      status !== '' &&
      !['Active', 'Inactive'].includes(status)
    ) {
      errors.status = 'Status must be Active or Inactive';
    }

    if (Object.keys(errors).length > 0) {
      res.status(400).json({
        success: false,
        message: Object.values(errors)[0],
        errors,
      });
      return;
    }

    const newDept = new Department({
      departmentName: nameResult.normalized,
      departmentCode: codeResult.normalized,
      description: descResult.normalized,
      managerId: managerResult.validId,
      status: status || 'Active',
    });

    await newDept.save();

    if (newDept.managerId) {
      await User.findByIdAndUpdate(
        newDept.managerId,
        { departmentId: newDept._id }
      );

      const projects = await Project.find({
        managerId: newDept.managerId
      });

      const teamMemberIds = [
        ...new Set(projects.flatMap(p => p.teamMembers))
      ];

      if (teamMemberIds.length > 0) {
        await User.updateMany(
          { _id: { $in: teamMemberIds } },
          { departmentId: newDept._id }
        );
      }
    }

    res.status(201).json({
      success: true,
      data: newDept,
      message: 'Department created successfully'
    });
  } catch (error: any) {
    console.error('Error creating department:', error);

    if (error?.code === 11000) {
      const duplicateField = error?.keyPattern?.departmentCode
        ? 'departmentCode'
        : 'departmentName';
      const duplicateMessage =
        duplicateField === 'departmentCode'
          ? 'Department code already exists'
          : 'Department name already exists';

      res.status(400).json({
        success: false,
        message: duplicateMessage,
        errors: { [duplicateField]: duplicateMessage },
      });
      return;
    }

    if (error?.name === 'ValidationError') {
      const firstMsg =
        Object.values(error.errors || {})
          .map((val: any) => val.message)
          .filter(Boolean)[0] || 'Validation error';
      res.status(400).json({
        success: false,
        message: firstMsg,
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Server Error'
    });
  }
};

export const updateDepartment = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const {
      departmentName,
      departmentCode,
      description,
      managerId,
      status
    } = req.body;

    const department = await Department.findById(id);

    if (!department) {
      res.status(404).json({
        success: false,
        message: 'Department not found'
      });
      return;
    }

    const errors: Record<string, string> = {};

    if (departmentName !== undefined) {
      const nameResult = validateDepartmentNameInput(departmentName);
      if (nameResult.error) {
        errors.departmentName = nameResult.error;
      } else {
        const existingName = await Department.findOne({
          _id: { $ne: id },
          departmentName: {
            $regex: new RegExp(`^${escapeRegex(nameResult.normalized)}$`, 'i'),
          },
        });
        if (existingName) {
          errors.departmentName = 'Department name already exists';
        } else {
          department.departmentName = nameResult.normalized;
        }
      }
    }

    if (
      departmentCode !== undefined &&
      departmentCode !== (department.departmentCode || '')
    ) {
      const codeResult = validateDepartmentCodeInput(departmentCode);
      if (codeResult.error) {
        errors.departmentCode = codeResult.error;
      } else if (codeResult.normalized) {
        const existingCode = await Department.findOne({
          _id: { $ne: id },
          departmentCode: {
            $regex: new RegExp(`^${escapeRegex(codeResult.normalized)}$`, 'i'),
          },
        });
        if (existingCode) {
          errors.departmentCode = 'Department code already exists';
        } else {
          department.departmentCode = codeResult.normalized;
        }
      }
    }

    let normalizedDesc = department.description;
    if (description !== undefined) {
      const descResult = validateDescriptionInput(description);
      if (descResult.error) {
        errors.description = descResult.error;
      } else {
        normalizedDesc = descResult.normalized ?? '';
      }
    }

    const oldManagerStr = department.managerId
      ? department.managerId.toString()
      : '';
    const newManagerStr = managerId ? managerId.toString() : '';

    if (managerId !== undefined && oldManagerStr !== newManagerStr && newManagerStr) {
      const managerResult = await validateManagerInput(managerId);
      if (managerResult.error) {
        errors.managerId = managerResult.error;
      }
    }

    if (Object.keys(errors).length > 0) {
      res.status(400).json({
        success: false,
        message: Object.values(errors)[0],
        errors,
      });
      return;
    }

    if (description !== undefined) {
      department.description = normalizedDesc;
    }

    if (managerId !== undefined) {
      if (oldManagerStr !== newManagerStr) {
        if (oldManagerStr) {
          await User.findByIdAndUpdate(
            oldManagerStr,
            { $unset: { departmentId: 1 } }
          );
        }

        if (managerId) {
          await User.findByIdAndUpdate(
            managerId,
            { departmentId: department._id }
          );

          const projects = await Project.find({
            managerId
          });

          const teamMemberIds = [
            ...new Set(projects.flatMap(p => p.teamMembers))
          ];

          if (teamMemberIds.length > 0) {
            await User.updateMany(
              { _id: { $in: teamMemberIds } },
              { departmentId: department._id }
            );
          }
        }
      }

      department.managerId = managerId || undefined;
    }

    if (status !== undefined) {
      department.status = status;
    }

    await department.save();

    res.status(200).json({
      success: true,
      data: department,
      message: 'Department updated successfully'
    });
  } catch (error: any) {
    console.error('Error updating department:', error);

    if (error?.code === 11000) {
      const duplicateField = error?.keyPattern?.departmentCode
        ? 'departmentCode'
        : 'departmentName';
      const duplicateMessage =
        duplicateField === 'departmentCode'
          ? 'Department code already exists'
          : 'Department name already exists';

      res.status(400).json({
        success: false,
        message: duplicateMessage,
        errors: { [duplicateField]: duplicateMessage },
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Server Error'
    });
  }
};

export const updateDepartmentStatus = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const department = await Department.findById(id);

    if (!department) {
      res.status(404).json({
        success: false,
        message: 'Department not found'
      });
      return;
    }

    if (status === 'Inactive') {
      const activeEmployees = await User.countDocuments({
        departmentId: id,
        status: 'Active'
      });

      if (activeEmployees > 0) {
        res.status(400).json({
          success: false,
          message: 'Cannot deactivate department with active employees'
        });
        return;
      }

      // UPDATED: Project status uses Active / Upcoming
      const activeProjects = await Project.countDocuments({
        departmentId: id,
        status: { $in: ['Active', 'Upcoming'] }
      });

      if (activeProjects > 0) {
        res.status(400).json({
          success: false,
          message: 'Cannot deactivate department with active projects'
        });
        return;
      }
    }

    department.status = status;

    await department.save();

    res.status(200).json({
      success: true,
      message: `Department marked as ${status}`
    });
  } catch (error) {
    console.error('Error updating department status:', error);

    res.status(500).json({
      success: false,
      message: 'Server Error'
    });
  }
};

export const getDepartmentDetails = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;

    const department = await Department.findById(id)
      .populate(
        'managerId',
        'firstName lastName email profileImage'
      );

    if (!department) {
      res.status(404).json({
        success: false,
        message: 'Department not found'
      });
      return;
    }

    const employees = await User.find({
      departmentId: id
    }).select(
      'firstName lastName email profileImage jobTitle status role'
    );

    const projects = await Project.find({
      departmentId: id
    }).select(
      'name status startDate endDate'
    );

    res.status(200).json({
      success: true,
      data: {
        department,
        employees,
        projects
      }
    });
  } catch (error) {
    console.error('Error fetching department details:', error);

    res.status(500).json({
      success: false,
      message: 'Server Error'
    });
  }
};