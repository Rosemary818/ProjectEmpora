import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Project } from '../models/project.model';
import { Department } from '../models/department.model';
import { User } from '../models/user.model';
import { AppError } from '../utils/error';
import { calculateProjectStatus } from '../utils/project.helper';
import { syncBenchStatus } from '../utils/bench.helper';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parseNormalizedDate = (dateInput: unknown): Date | null => {
  if (typeof dateInput !== 'string' && !(dateInput instanceof Date)) {
    return null;
  }

  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    if (!trimmed) return null;

    const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (ymdMatch) {
      const year = Number(ymdMatch[1]);
      const month = Number(ymdMatch[2]);
      const day = Number(ymdMatch[3]);
      const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
      if (
        parsed.getFullYear() !== year ||
        parsed.getMonth() !== month - 1 ||
        parsed.getDate() !== day
      ) {
        return null;
      }
      return parsed;
    }
  }

  const d = new Date(dateInput);
  if (isNaN(d.getTime())) {
    return null;
  }
  d.setHours(0, 0, 0, 0);
  return d;
};

const validateProjectNameInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null) {
    return { error: 'Project name is required', normalized: '' };
  }
  if (typeof value !== 'string') {
    return { error: 'Project name must be a valid text value', normalized: '' };
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return {
      error:
        value.length > 0
          ? 'Project name cannot be empty or contain only spaces'
          : 'Project name is required',
      normalized: '',
    };
  }

  if (/\s{2,}/.test(trimmed)) {
    return {
      error: 'Project name cannot contain multiple consecutive spaces',
      normalized: trimmed,
    };
  }

  if (!/^[A-Za-z0-9 &._()+/:-]+$/.test(trimmed)) {
    return {
      error:
        'Project name contains invalid special characters',
      normalized: trimmed,
    };
  }

  if (!/[A-Za-z]/.test(trimmed)) {
    return {
      error: /^\d+$/.test(trimmed)
        ? 'Project name cannot contain numbers only; it must include at least one letter'
        : 'Project name must contain at least one alphabetic character',
      normalized: trimmed,
    };
  }

  if (/^[-]|[-]$/.test(trimmed) || /-\s*-/.test(trimmed)) {
    return {
      error: 'Hyphens must be placed appropriately within the project name',
      normalized: trimmed,
    };
  }

  if (trimmed.length < 2) {
    return {
      error: 'Project name must be at least 2 characters',
      normalized: trimmed,
    };
  }

  if (trimmed.length > 100) {
    return {
      error: 'Project name cannot exceed 100 characters',
      normalized: trimmed,
    };
  }

  return { normalized: trimmed };
};

const validateProjectDescriptionInput = (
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

const validateRequiredSkillsInput = (
  value: unknown
): { error?: string; normalized: string[] } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: [] };
  }

  let rawSkills: string[];
  if (Array.isArray(value)) {
    if (value.length === 0) return { normalized: [] };
    if (!value.every((v) => typeof v === 'string')) {
      return { error: 'Required skills must be valid text values', normalized: [] };
    }
    rawSkills = value;
  } else if (typeof value === 'string') {
    if (value.trim().length === 0) {
      return { error: 'Required skills cannot contain only spaces', normalized: [] };
    }
    rawSkills = value.split(',');
  } else {
    return { error: 'Invalid required skills format', normalized: [] };
  }

  const normalizedSkills: string[] = [];
  const seen = new Set<string>();

  for (const item of rawSkills) {
    const cleaned = item.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      return {
        error: 'Skills cannot contain empty values (remove extra commas)',
        normalized: [],
      };
    }
    if (!/^[A-Za-z0-9 .+#/-]+$/.test(cleaned)) {
      return {
        error: `Invalid skill "${cleaned}": special characters alone or unsupported symbols are not allowed`,
        normalized: [],
      };
    }
    if (!/[A-Za-z]/.test(cleaned)) {
      return {
        error: `Invalid skill "${cleaned}": numbers-only or symbol-only skills are not allowed`,
        normalized: [],
      };
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      return {
        error: `Duplicate skill "${cleaned}" is not allowed`,
        normalized: [],
      };
    }
    seen.add(key);
    normalizedSkills.push(cleaned);
  }

  return { normalized: normalizedSkills };
};

const validateExperienceRequiredInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || value === '') {
    return { error: 'Experience required is required', normalized: '' };
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    return { error: 'Experience required must be a valid number', normalized: '' };
  }

  const strVal = String(value).trim();
  if (!strVal) {
    return { error: 'Experience required is required', normalized: '' };
  }

  if (/^-\d+(\.\d+)?$/.test(strVal)) {
    return { error: 'Experience required cannot be negative', normalized: strVal };
  }

  if (!/^\d+(\.\d{1,2})?$/.test(strVal)) {
    return {
      error:
        'Experience required must be a valid non-negative number (no letters or special characters)',
      normalized: strVal,
    };
  }

  const num = Number(strVal);
  if (isNaN(num) || num < 0) {
    return {
      error: 'Experience required must be a valid non-negative number',
      normalized: strVal,
    };
  }

  if (num > 50) {
    return {
      error: 'Experience required cannot exceed 50 years',
      normalized: strVal,
    };
  }

  return { normalized: strVal };
};

// HRAdmin/SuperAdmin: Create Project
export const createProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      name,
      description,
      startDate,
      endDate,
      status,
      departmentId,
      managerId,
      requiredSkills,
      experienceRequired,
    } = req.body;

    const errors: Record<string, string> = {};

    const nameResult = validateProjectNameInput(name);
    if (nameResult.error) {
      errors.name = nameResult.error;
    } else {
      const existingName = await Project.findOne({
        name: { $regex: new RegExp(`^${escapeRegex(nameResult.normalized)}$`, 'i') },
      });
      if (existingName) {
        errors.name = 'A project with this name already exists';
      }
    }

    const descResult = validateProjectDescriptionInput(description);
    if (descResult.error) {
      errors.description = descResult.error;
    }

    let validDepartmentId: string | undefined = undefined;
    if (departmentId !== undefined && departmentId !== null && departmentId !== '') {
      if (typeof departmentId !== 'string' || !mongoose.Types.ObjectId.isValid(departmentId)) {
        errors.departmentId = 'Invalid department selected';
      } else {
        const dept = await Department.findById(departmentId).select('_id');
        if (!dept) {
          errors.departmentId = 'Selected department does not exist';
        } else {
          validDepartmentId = departmentId;
        }
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const start = parseNormalizedDate(startDate);
    if (!startDate) {
      errors.startDate = 'Start date is required';
    } else if (!start) {
      errors.startDate = 'Invalid start date';
    } else if (start.getTime() < today.getTime()) {
      errors.startDate = 'Start date cannot be in the past. Please select today or a future date';
    }

    const end = parseNormalizedDate(endDate);
    if (!endDate) {
      errors.endDate = 'End date is required';
    } else if (!end) {
      errors.endDate = 'Invalid end date';
    } else if (end.getTime() < today.getTime()) {
      errors.endDate = 'End date cannot be in the past. Please select today or a future date';
    } else if (start && end.getTime() < start.getTime()) {
      errors.endDate = 'End date cannot be earlier than start date';
    }

    let validManagerId: string | undefined = undefined;
    if (managerId !== undefined && managerId !== null && managerId !== '') {
      if (typeof managerId !== 'string' || !mongoose.Types.ObjectId.isValid(managerId)) {
        errors.managerId = 'Invalid manager selected';
      } else {
        const manager = await User.findById(managerId).select('role status');
        if (!manager) {
          errors.managerId = 'Selected manager does not exist';
        } else if (manager.role !== 'Manager') {
          errors.managerId = 'Selected user must be a Manager account';
        } else if (manager.status !== 'Active') {
          errors.managerId = 'Selected manager must be an Active user';
        } else {
          validManagerId = managerId;
        }
      }
    }

    const skillsResult = validateRequiredSkillsInput(requiredSkills);
    if (skillsResult.error) {
      errors.requiredSkills = skillsResult.error;
    }

    const expResult = validateExperienceRequiredInput(experienceRequired);
    if (expResult.error) {
      errors.experienceRequired = expResult.error;
    }

    if (Object.keys(errors).length > 0) {
      res.status(400).json({
        success: false,
        message: Object.values(errors)[0],
        errors,
      });
      return;
    }

    const calculatedStatus = calculateProjectStatus(start!, end!, status);

    const project = await Project.create({
      name: nameResult.normalized,
      description: descResult.normalized,
      startDate: start!,
      endDate: end!,
      status: calculatedStatus,
      departmentId: validDepartmentId,
      managerId: validManagerId,
      requiredSkills: skillsResult.normalized,
      experienceRequired: expResult.normalized,
      createdBy: req.user._id,
      teamMembers: [],
    });

    if (project.managerId) {
      await project.populate('managerId', 'firstName lastName email profileImage');
    }

    res.status(201).json({
      success: true,
      data: project,
      message: 'Project created successfully',
    });
  } catch (error: any) {
    next(error);
  }
};

// HRAdmin/SuperAdmin: Get all projects
export const getAllProjects = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const projects = await Project.find()
      .populate('managerId', 'firstName lastName email profileImage')
      .populate('teamMembers', 'firstName lastName email profileImage')
      .sort('-createdAt');

    const updatedProjects = projects.map(p => {
      const pObj = p.toObject();
      if (pObj.status !== 'On Hold') {
        pObj.status = calculateProjectStatus(pObj.startDate, pObj.endDate, pObj.status) as any;
      }
      return pObj;
    });

    res.status(200).json({
      success: true,
      data: updatedProjects,
    });
  } catch (error: any) {
    next(error);
  }
};

// HRAdmin/SuperAdmin: Update Project
export const updateProject = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) {
      return next(new AppError('Project not found', 404));
    }

    const { name, description, startDate, endDate, status, managerId } = req.body;

    if (name) project.name = name;
    if (description) project.description = description;
    if (startDate) project.startDate = startDate;
    if (endDate) project.endDate = endDate;
    
    if (new Date(project.endDate) < new Date(project.startDate)) {
      return next(new AppError('End date cannot be before start date', 400));
    }

    const previousStatus = project.status;
    project.status = calculateProjectStatus(project.startDate, project.endDate, status || previousStatus) as any;
    
    if (managerId && managerId !== project.managerId?.toString()) {
      const manager = await User.findById(managerId);
      if (!manager || manager.role !== 'Manager') {
        return next(new AppError('Invalid manager selected', 400));
      }
      project.managerId = managerId;
      
      if (project.teamMembers && project.teamMembers.length > 0) {
        if (manager.departmentId) {
          await User.updateMany(
            { _id: { $in: project.teamMembers } },
            { departmentId: manager.departmentId }
          );
        } else {
          await User.updateMany(
            { _id: { $in: project.teamMembers } },
            { $unset: { departmentId: 1 } }
          );
        }
      }
    }

    await project.save();
    await project.populate('managerId', 'firstName lastName email profileImage');

    if (previousStatus !== 'Completed' && project.status === 'Completed') {
      for (const empId of project.teamMembers) {
        await syncBenchStatus(empId);
      }
    } else if (previousStatus !== project.status || startDate || endDate) {
      // If status changed or dates changed, re-sync all members
      for (const empId of project.teamMembers) {
        await syncBenchStatus(empId);
      }
    }

    res.status(200).json({
      success: true,
      data: project,
    });
  } catch (error: any) {
    next(error);
  }
};

// Manager: Get My Projects
export const getMyProjects = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const projects = await Project.find({ managerId: req.user._id })
      .populate('managerId', 'firstName lastName email profileImage')
      .populate('teamMembers', 'firstName lastName email profileImage')
      .sort('-createdAt');

    const updatedProjects = projects.map(p => {
      const pObj = p.toObject();
      if (pObj.status !== 'On Hold') {
        pObj.status = calculateProjectStatus(pObj.startDate, pObj.endDate, pObj.status) as any;
      }
      return pObj;
    });

    res.status(200).json({
      success: true,
      data: updatedProjects,
    });
  } catch (error: any) {
    next(error);
  }
};

// Employee: Get Assigned Projects
export const getAssignedProjects = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const projects = await Project.find({ teamMembers: req.user._id })
      .populate('managerId', 'firstName lastName email profileImage')
      .populate('teamMembers', 'firstName lastName email profileImage')
      .sort('-createdAt');

    const updatedProjects = projects.map(p => {
      const pObj = p.toObject();
      if (pObj.status !== 'On Hold') {
        pObj.status = calculateProjectStatus(pObj.startDate, pObj.endDate, pObj.status) as any;
      }
      return pObj;
    });

    res.status(200).json({
      success: true,
      data: updatedProjects,
    });
  } catch (error: any) {
    next(error);
  }
};

// Manager: Add Team Member
export const addTeamMember = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { employeeId } = req.body;
    const project = await Project.findById(req.params.id);

    if (!project) {
      return next(new AppError('Project not found', 404));
    }

    if (project.managerId?.toString() !== req.user._id.toString() && req.user.role !== 'SuperAdmin') {
      return next(new AppError('Not authorized to modify this project', 403));
    }

    const employee = await User.findById(employeeId);
    if (!employee || employee.role !== 'Employee') {
      return next(new AppError('Only users with role Employee can be added to the team', 400));
    }

    if (project.teamMembers.includes(employeeId)) {
      return next(new AppError('Employee is already in the project team', 400));
    }

    if (project.status === 'Completed') {
      return next(new AppError('Cannot add team members to a completed project', 400));
    }

    project.teamMembers.push(employeeId);
    await project.save();

    const manager = await User.findById(project.managerId);
    if (manager && manager.departmentId) {
      employee.departmentId = manager.departmentId;
      await employee.save();
    }

    await syncBenchStatus(employeeId);

    await project.populate('managerId', 'firstName lastName email profileImage');
    await project.populate('teamMembers', 'firstName lastName email profileImage');

    res.status(200).json({
      success: true,
      data: project,
    });
  } catch (error: any) {
    next(error);
  }
};

// Manager: Remove Team Member
export const removeTeamMember = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { employeeId } = req.params;
    const project = await Project.findById(req.params.id);

    if (!project) {
      return next(new AppError('Project not found', 404));
    }

    if (project.managerId?.toString() !== req.user._id.toString() && req.user.role !== 'SuperAdmin') {
      return next(new AppError('Not authorized to modify this project', 403));
    }

    project.teamMembers = project.teamMembers.filter(id => id.toString() !== employeeId);
    await project.save();

    const employee = await User.findById(employeeId);
    if (employee) {
      employee.departmentId = undefined;
      await employee.save();
      await syncBenchStatus(employeeId);
    }

    await project.populate('managerId', 'firstName lastName email profileImage');
    await project.populate('teamMembers', 'firstName lastName email profileImage');

    res.status(200).json({
      success: true,
      data: project,
    });
  } catch (error: any) {
    next(error);
  }
};

// Manager: Get Available Employees (Active Employees not in this project, or just all Active Employees)
export const getAvailableEmployees = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const projectId = req.query.projectId as string;
    
    // Find employees
    let query: any = { role: 'Employee', status: 'Active' };
    
    if (projectId) {
      const project = await Project.findById(projectId);
      if (project) {
        query._id = { $nin: project.teamMembers };
      }
    }

    const employees = await User.find(query).select('firstName lastName email profileImage');

    res.status(200).json({
      success: true,
      data: employees,
    });
  } catch (error: any) {
    next(error);
  }
};
