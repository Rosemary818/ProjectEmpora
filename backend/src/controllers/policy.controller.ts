import { Request, Response } from 'express';
import { Policy } from '../models/policy.model';

const ALLOWED_POLICY_CATEGORIES = [
  'Leave',
  'Attendance',
  'Work From Home',
  'Code of Conduct',
  'IT & Security',
  'Holiday',
  'Travel',
  'Payroll & Salary',
  'Employee Benefits',
  'General HR',
];

const ALLOWED_POLICY_STATUSES = ['Active', 'Inactive'];

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const normalizeSpaces = (value: string): string => value.trim().replace(/\s+/g, ' ');

const normalizeContentSpaces = (value: string): string =>
  value
    .trim()
    .replace(/[^\S\r\n]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n');

const validatePolicyTitleInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Policy title is required', normalized: '' };
  }

  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Policy title cannot be empty or contain only spaces'
          : 'Policy title is required',
      normalized: '',
    };
  }

  const normalized = normalizeSpaces(value);

  if (!/^[A-Za-z0-9 ,.:;'"()&/!?-]+$/.test(normalized)) {
    return {
      error:
        'Policy title can only contain letters, numbers, spaces, and standard punctuation',
      normalized,
    };
  }

  if (!/[A-Za-z]/.test(normalized)) {
    return {
      error: /^\d+$/.test(normalized)
        ? 'Policy title cannot contain numbers only; it must include at least one letter'
        : 'Policy title must contain at least one alphabetic character',
      normalized,
    };
  }

  if (normalized.length < 3) {
    return { error: 'Policy title must be at least 3 characters', normalized };
  }

  if (normalized.length > 100) {
    return { error: 'Policy title cannot exceed 100 characters', normalized };
  }

  return { normalized };
};

const validatePolicyDescriptionInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: '' };
  }
  if (typeof value !== 'string') {
    return { error: 'Short description must be a valid text value', normalized: '' };
  }

  if (value.trim().length === 0) {
    return { error: 'Short description cannot contain only spaces', normalized: '' };
  }

  const normalized = normalizeSpaces(value);

  if (!/[A-Za-z]/.test(normalized)) {
    if (/^-\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Short description cannot be a negative number and must contain at least one alphabetic character',
        normalized,
      };
    }
    if (/^\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Short description cannot contain numbers only and must contain at least one alphabetic character',
        normalized,
      };
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return {
        error:
          'Short description cannot contain special characters alone and must contain at least one alphabetic character',
        normalized,
      };
    }
    return {
      error: 'Short description must contain at least one alphabetic character',
      normalized,
    };
  }

  if (normalized.length > 250) {
    return {
      error: 'Short description cannot exceed 250 characters',
      normalized,
    };
  }

  return { normalized };
};

const validatePolicyContentInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Policy content is required', normalized: '' };
  }

  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Policy content cannot be empty or contain only spaces'
          : 'Policy content is required',
      normalized: '',
    };
  }

  const normalized = normalizeContentSpaces(value);

  if (!/[A-Za-z]/.test(normalized)) {
    if (/^-?\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Policy content cannot contain numbers only; it must include meaningful text',
        normalized,
      };
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return {
        error:
          'Policy content cannot contain special characters alone; it must include meaningful text',
        normalized,
      };
    }
    return {
      error: 'Policy content must contain meaningful alphabetic text',
      normalized,
    };
  }

  if (normalized.length < 10) {
    return {
      error: 'Policy content must be at least 10 characters',
      normalized,
    };
  }

  if (normalized.length > 10000) {
    return {
      error: 'Policy content cannot exceed 10,000 characters',
      normalized,
    };
  }

  return { normalized };
};

// @desc    Create a new policy
// @route   POST /api/policies
// @access  Private (HR Admin)
export const createPolicy = async (req: Request, res: Response): Promise<void> => {
  try {
    const { title, category, description, content, status } = req.body;

    const errors: Record<string, string> = {};

    const titleResult = validatePolicyTitleInput(title);
    if (titleResult.error) {
      errors.title = titleResult.error;
    } else {
      const existingTitle = await Policy.findOne({
        title: { $regex: new RegExp(`^${escapeRegex(titleResult.normalized)}$`, 'i') },
      });
      if (existingTitle) {
        errors.title = 'A policy with this title already exists';
      }
    }

    if (!category || typeof category !== 'string' || !category.trim()) {
      errors.category = 'Please select a policy category';
    } else if (!ALLOWED_POLICY_CATEGORIES.includes(category)) {
      errors.category = 'Invalid policy category selected';
    }

    const descResult = validatePolicyDescriptionInput(description);
    if (descResult.error) {
      errors.description = descResult.error;
    }

    const contentResult = validatePolicyContentInput(content);
    if (contentResult.error) {
      errors.content = contentResult.error;
    }

    const resolvedStatus = status === undefined || status === null || status === '' ? 'Active' : status;
    if (!ALLOWED_POLICY_STATUSES.includes(resolvedStatus)) {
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

    const policy = new Policy({
      title: titleResult.normalized,
      category,
      description: descResult.normalized,
      content: contentResult.normalized,
      status: resolvedStatus,
      createdBy: (req as any).user._id,
    });

    const savedPolicy = await policy.save();

    res.status(201).json({
      success: true,
      data: savedPolicy,
      message: 'Policy created successfully',
    });
  } catch (error: any) {
    console.error('Error creating policy:', error);
    res.status(400).json({
      success: false,
      message: error.message || 'Failed to create policy',
    });
  }
};

// @desc    Get all policies
// @route   GET /api/policies
// @access  Private (All)
export const getPolicies = async (req: Request, res: Response): Promise<void> => {
  try {
    const userRole = (req as any).user.role;
    let query: any = {};

    // Only HR Admins can see inactive policies
    if (userRole !== 'HRAdmin' && userRole !== 'SuperAdmin') {
      query.status = 'Active';
    }

    // Filter by category
    if (req.query.category && req.query.category !== 'All') {
      query.category = req.query.category;
    }

    // Filter by search term
    if (req.query.search) {
      query.$text = { $search: req.query.search as string };
    }

    const policies = await Policy.find(query).sort({ updatedAt: -1 }).populate('createdBy', 'firstName lastName');

    res.status(200).json({
      success: true,
      count: policies.length,
      data: policies,
    });
  } catch (error: any) {
    console.error('Error fetching policies:', error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
    });
  }
};

// @desc    Get policy by ID
// @route   GET /api/policies/:id
// @access  Private (All)
export const getPolicyById = async (req: Request, res: Response): Promise<void> => {
  try {
    const policy = await Policy.findById(req.params.id).populate('createdBy', 'firstName lastName');

    if (!policy) {
      res.status(404).json({
        success: false,
        message: 'Policy not found',
      });
      return;
    }

    const userRole = (req as any).user.role;
    // Non-admins cannot view inactive policies
    if (policy.status === 'Inactive' && userRole !== 'HRAdmin' && userRole !== 'SuperAdmin') {
      res.status(403).json({
        success: false,
        message: 'You do not have permission to view this policy',
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: policy,
    });
  } catch (error: any) {
    console.error('Error fetching policy by ID:', error);
    if (error.kind === 'ObjectId') {
      res.status(404).json({
        success: false,
        message: 'Policy not found',
      });
      return;
    }
    res.status(500).json({
      success: false,
      message: 'Server Error',
    });
  }
};

// @desc    Update a policy
// @route   PUT /api/policies/:id
// @access  Private (HR Admin)
export const updatePolicy = async (req: Request, res: Response): Promise<void> => {
  try {
    let policy = await Policy.findById(req.params.id);

    if (!policy) {
      res.status(404).json({
        success: false,
        message: 'Policy not found',
      });
      return;
    }

    const { title, category, description, content, status } = req.body;

    const errors: Record<string, string> = {};
    const updates: Record<string, any> = {};

    if (title !== undefined) {
      const titleResult = validatePolicyTitleInput(title);
      if (titleResult.error) {
        errors.title = titleResult.error;
      } else {
        const existingTitle = await Policy.findOne({
          _id: { $ne: req.params.id },
          title: { $regex: new RegExp(`^${escapeRegex(titleResult.normalized)}$`, 'i') },
        });
        if (existingTitle) {
          errors.title = 'A policy with this title already exists';
        } else {
          updates.title = titleResult.normalized;
        }
      }
    }

    if (category !== undefined) {
      if (!category || typeof category !== 'string' || !ALLOWED_POLICY_CATEGORIES.includes(category)) {
        errors.category = 'Invalid policy category selected';
      } else {
        updates.category = category;
      }
    }

    if (description !== undefined) {
      const descResult = validatePolicyDescriptionInput(description);
      if (descResult.error) {
        errors.description = descResult.error;
      } else {
        updates.description = descResult.normalized;
      }
    }

    if (content !== undefined) {
      const contentResult = validatePolicyContentInput(content);
      if (contentResult.error) {
        errors.content = contentResult.error;
      } else {
        updates.content = contentResult.normalized;
      }
    }

    if (status !== undefined) {
      if (!ALLOWED_POLICY_STATUSES.includes(status)) {
        errors.status = 'Status must be Active or Inactive';
      } else {
        updates.status = status;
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

    policy = await Policy.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    ).populate('createdBy', 'firstName lastName');

    res.status(200).json({
      success: true,
      data: policy,
      message: 'Policy updated successfully',
    });
  } catch (error: any) {
    console.error('Error updating policy:', error);
    res.status(400).json({
      success: false,
      message: error.message || 'Failed to update policy',
    });
  }
};

// @desc    Delete a policy
// @route   DELETE /api/policies/:id
// @access  Private (HR Admin)
export const deletePolicy = async (req: Request, res: Response): Promise<void> => {
  try {
    const policy = await Policy.findById(req.params.id);

    if (!policy) {
      res.status(404).json({
        success: false,
        message: 'Policy not found',
      });
      return;
    }

    await policy.deleteOne();

    res.status(200).json({
      success: true,
      data: {},
      message: 'Policy deleted successfully',
    });
  } catch (error: any) {
    console.error('Error deleting policy:', error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
    });
  }
};
