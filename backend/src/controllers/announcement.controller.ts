import { Request, Response, NextFunction } from 'express';
import { Announcement } from '../models/announcement.model';
import { Notification } from '../models/notification.model';
import { User } from '../models/user.model';
import { Project } from '../models/project.model';
import { AppError } from '../utils/error';

const ALLOWED_ANNOUNCEMENT_CATEGORIES = [
  'General',
  'HR',
  'Policy',
  'Leave',
  'Attendance',
  'Payroll',
  'Events',
  'Important',
  'Other',
];

const ALLOWED_ANNOUNCEMENT_PRIORITIES = ['Normal', 'Important', 'Urgent'];

const ALLOWED_CREATE_TARGET_AUDIENCES = [
  'All Employees',
  'Employees',
  'Managers',
  'HR Admins',
];

const ALLOWED_CREATE_STATUSES = ['Draft', 'Published'];
const ALLOWED_UPDATE_STATUSES = ['Draft', 'Published', 'Archived'];

const normalizeSingleLineSpaces = (value: string): string =>
  value.trim().replace(/\s+/g, ' ');

const normalizeContentText = (value: string): string =>
  value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/\s{2,}/g, ' '))
    .join('\n')
    .trim()
    .replace(/\n{3,}/g, '\n\n');

const hasMeaningfulAnnouncementWords = (text: string): boolean => {
  const words = text.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const alphaWords = words.filter((w) => /^[A-Za-z]+$/.test(w));
  if (alphaWords.length === 0) {
    return words.some(
      (w) => /[A-Za-z]{2,}/.test(w) && !/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w)
    );
  }
  return alphaWords.some((w) => {
    if (/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w)) return false;
    if (w.length >= 3 && !/[aeiouyAEIOUY]/.test(w)) return false;
    return true;
  });
};

const hasRepeatedMeaninglessLetters = (text: string): boolean => {
  const words = text.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.some(
    (w) => w.toLowerCase() !== 'www' && /([A-Za-z])\1{2,}/i.test(w)
  );
};

const validateAnnouncementTitleInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Title is required', normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Title cannot be empty or contain only spaces'
          : 'Title is required',
      normalized: '',
    };
  }

  const normalized = normalizeSingleLineSpaces(value);

  if (!/^[A-Za-z0-9 ,.:;'"()&/!?-]+$/.test(normalized)) {
    return {
      error:
        'Title can only contain letters, numbers, spaces, and standard punctuation',
      normalized,
    };
  }
  if (!/[A-Za-z]/.test(normalized)) {
    return {
      error: /^\d+$/.test(normalized)
        ? 'Title cannot contain numbers only; it must include at least one letter'
        : 'Title must contain at least one alphabetic character',
      normalized,
    };
  }
  if (!/^[A-Za-z0-9]/.test(normalized) || /[-,:;&/]$/.test(normalized)) {
    return {
      error:
        'Title must start with a letter or number and cannot end with trailing punctuation',
      normalized,
    };
  }
  if (/([.,:;'"()&/!?-])\1+/.test(normalized) || /-\s*-/.test(normalized)) {
    return {
      error: 'Title cannot contain repeated or consecutive punctuation',
      normalized,
    };
  }
  if (hasRepeatedMeaninglessLetters(normalized)) {
    return {
      error: 'Title must contain meaningful text without repeated random characters',
      normalized,
    };
  }
  if (!hasMeaningfulAnnouncementWords(normalized)) {
    return {
      error: 'Title must contain meaningful text',
      normalized,
    };
  }
  if (normalized.length < 3) {
    return { error: 'Title must be at least 3 characters', normalized };
  }
  if (normalized.length > 100) {
    return { error: 'Title cannot exceed 100 characters', normalized };
  }

  return { normalized };
};

const validateAnnouncementSummaryInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Summary is required', normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Summary cannot be empty or contain only spaces'
          : 'Summary is required',
      normalized: '',
    };
  }

  const normalized = normalizeSingleLineSpaces(value);

  if (!/[A-Za-z]/.test(normalized)) {
    if (/^-\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Summary cannot be a negative number; it must contain meaningful text',
        normalized,
      };
    }
    if (/^\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Summary cannot contain numbers only; it must include meaningful text',
        normalized,
      };
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return {
        error:
          'Summary cannot contain special characters alone; it must include meaningful text',
        normalized,
      };
    }
    return {
      error: 'Summary must contain at least one alphabetic character',
      normalized,
    };
  }
  if (/^-[^\s]/.test(normalized) || !/^[A-Za-z0-9"'(-]/.test(normalized)) {
    return {
      error: 'Summary must begin with valid text',
      normalized,
    };
  }
  if (/([.,:;'"()&/!?%@#*_-])\1{2,}/.test(normalized) || /-\s*-/.test(normalized)) {
    return {
      error: 'Summary cannot contain repeated meaningless punctuation',
      normalized,
    };
  }
  if (hasRepeatedMeaninglessLetters(normalized)) {
    return {
      error: 'Summary must contain meaningful text without repeated random characters',
      normalized,
    };
  }
  if (!hasMeaningfulAnnouncementWords(normalized)) {
    return {
      error: 'Summary must contain meaningful text',
      normalized,
    };
  }
  if (normalized.length < 5) {
    return { error: 'Summary must be at least 5 characters', normalized };
  }
  if (normalized.length > 250) {
    return { error: 'Summary cannot exceed 250 characters', normalized };
  }

  return { normalized };
};

const validateAnnouncementContentInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Content is required', normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Content cannot be empty or contain only spaces'
          : 'Content is required',
      normalized: '',
    };
  }

  const normalized = normalizeContentText(value);

  if (!/[A-Za-z]/.test(normalized)) {
    if (/^-?\d+(\.\d+)?$/.test(normalized)) {
      return {
        error:
          'Content cannot contain numbers only; it must include meaningful text',
        normalized,
      };
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return {
        error:
          'Content cannot contain special characters alone; it must include meaningful text',
        normalized,
      };
    }
    return {
      error: 'Content must contain at least one alphabetic character',
      normalized,
    };
  }
  if (
    /^-[^\s]/.test(normalized) ||
    !/^[A-Za-z0-9"'(*•\[-]/.test(normalized) ||
    (normalized.startsWith('-') && !/^-\s+[A-Za-z0-9]/.test(normalized))
  ) {
    return {
      error: 'Content must begin with meaningful announcement text',
      normalized,
    };
  }
  if (/([A-Za-z])\1{3,}/i.test(normalized)) {
    return {
      error: 'Content must contain meaningful text without repeated random characters',
      normalized,
    };
  }
  if (!hasMeaningfulAnnouncementWords(normalized)) {
    return {
      error: 'Content must contain meaningful announcement text',
      normalized,
    };
  }
  if (normalized.length < 10) {
    return { error: 'Content must be at least 10 characters', normalized };
  }
  if (normalized.length > 10000) {
    return { error: 'Content cannot exceed 10,000 characters', normalized };
  }

  return { normalized };
};

const validateAnnouncementExpiryInput = (
  value: unknown
): { error?: string; normalized?: Date } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: undefined };
  }

  if (typeof value !== 'string' && !(value instanceof Date)) {
    return { error: 'Please select a valid expiry date' };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return { normalized: undefined };
    }

    const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (ymdMatch) {
      const year = Number(ymdMatch[1]);
      const month = Number(ymdMatch[2]);
      const day = Number(ymdMatch[3]);
      const parsedStart = new Date(year, month - 1, day, 0, 0, 0, 0);
      if (
        parsedStart.getFullYear() !== year ||
        parsedStart.getMonth() !== month - 1 ||
        parsedStart.getDate() !== day
      ) {
        return { error: 'Please enter a valid expiry date' };
      }
      if (parsedStart.getTime() < today.getTime()) {
        return { error: 'Expiry date cannot be in the past' };
      }
      // End of selected local day so announcements expiring today stay active until the day ends
      return { normalized: new Date(year, month - 1, day, 23, 59, 59, 999) };
    }
  }

  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) {
    return { error: 'Please enter a valid expiry date' };
  }

  const parsedDay = new Date(parsed);
  parsedDay.setHours(0, 0, 0, 0);
  if (parsedDay.getTime() < today.getTime()) {
    return { error: 'Expiry date cannot be in the past' };
  }

  return { normalized: parsed };
};

// Helper to determine target users based on audience
const getTargetUserIds = async (announcement: any): Promise<string[]> => {
  let userQuery: any = { status: 'Active' };
  
  switch (announcement.targetAudience) {
    case 'All Employees':
      userQuery.role = { $in: ['Employee', 'Manager', 'HRAdmin'] };
      break;
    case 'Employees':
      userQuery.role = 'Employee';
      break;
    case 'Managers':
      userQuery.role = 'Manager';
      break;
    case 'HR Admins':
      userQuery.role = 'HRAdmin';
      break;
    case 'Specific Department':
      userQuery.role = { $in: ['Employee', 'Manager'] };
      if (announcement.targetDepartment) {
        userQuery.department = announcement.targetDepartment;
      }
      break;
    case 'Specific Project Team':
      if (announcement.targetProjectId) {
        const project = await Project.findById(announcement.targetProjectId);
        if (project) {
          const teamMemberIds = project.teamMembers.map(id => id.toString());
          if (project.managerId) {
            teamMemberIds.push(project.managerId.toString());
          }
          userQuery._id = { $in: teamMemberIds };
        } else {
          return [];
        }
      }
      break;
    default:
      return [];
  }
  
  const users = await User.find(userQuery).select('_id');
  return users.map(u => u._id.toString());
};

export const createAnnouncement = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      title,
      summary,
      content,
      category,
      priority,
      targetAudience,
      targetDepartment,
      targetProjectId,
      status,
      expiresAt,
    } = req.body;

    const errors: Record<string, string> = {};

    const titleResult = validateAnnouncementTitleInput(title);
    if (titleResult.error) {
      errors.title = titleResult.error;
    }

    const summaryResult = validateAnnouncementSummaryInput(summary);
    if (summaryResult.error) {
      errors.summary = summaryResult.error;
    }

    const contentResult = validateAnnouncementContentInput(content);
    if (contentResult.error) {
      errors.content = contentResult.error;
    }

    if (
      !category ||
      typeof category !== 'string' ||
      !ALLOWED_ANNOUNCEMENT_CATEGORIES.includes(category)
    ) {
      errors.category = 'Please select a valid category';
    }

    if (
      !priority ||
      typeof priority !== 'string' ||
      !ALLOWED_ANNOUNCEMENT_PRIORITIES.includes(priority)
    ) {
      errors.priority = 'Please select a valid priority (Normal, Important, or Urgent)';
    }

    if (
      !targetAudience ||
      typeof targetAudience !== 'string' ||
      !ALLOWED_CREATE_TARGET_AUDIENCES.includes(targetAudience)
    ) {
      errors.targetAudience = 'Please select a valid target audience';
    }

    const expiryResult = validateAnnouncementExpiryInput(expiresAt);
    if (expiryResult.error) {
      errors.expiresAt = expiryResult.error;
    }

    const resolvedStatus =
      status === undefined || status === null || status === '' ? 'Draft' : status;
    if (
      typeof resolvedStatus !== 'string' ||
      !ALLOWED_CREATE_STATUSES.includes(resolvedStatus)
    ) {
      errors.status = 'Status must be Draft or Published';
    }

    if (Object.keys(errors).length > 0) {
      res.status(400).json({
        success: false,
        message: Object.values(errors)[0],
        errors,
      });
      return;
    }

    const announcement = await Announcement.create({
      title: titleResult.normalized,
      summary: summaryResult.normalized,
      content: contentResult.normalized,
      category,
      priority,
      targetAudience,
      targetDepartment,
      targetProjectId,
      status: resolvedStatus,
      publishedBy: req.user.id,
      publishedAt: resolvedStatus === 'Published' ? new Date() : undefined,
      expiresAt: expiryResult.normalized,
    });

    // If immediately published, generate notifications
    if (announcement.status === 'Published') {
      const targetUserIds = await getTargetUserIds(announcement);
      const notifications = targetUserIds.map(userId => ({
        userId,
        type: 'Announcement',
        title: `New Announcement: ${announcement.title}`,
        message: announcement.summary,
        relatedAnnouncementId: announcement._id,
      }));

      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
      }
    }

    res.status(201).json({
      success: true,
      data: announcement,
      message:
        announcement.status === 'Published'
          ? 'Announcement published successfully'
          : 'Announcement saved as draft',
    });
  } catch (error) {
    next(error);
  }
};

export const publishAnnouncement = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) {
      return next(new AppError('Announcement not found', 404));
    }

    if (announcement.status === 'Published') {
      return next(new AppError('Announcement is already published', 400));
    }

    announcement.status = 'Published';
    announcement.publishedAt = new Date();
    await announcement.save();

    const targetUserIds = await getTargetUserIds(announcement);
    const notifications = targetUserIds.map(userId => ({
      userId,
      type: 'Announcement',
      title: `New Announcement: ${announcement.title}`,
      message: announcement.summary,
      relatedAnnouncementId: announcement._id,
    }));

    if (notifications.length > 0) {
      await Notification.insertMany(notifications);
    }

    res.status(200).json({
      success: true,
      data: announcement,
    });
  } catch (error) {
    next(error);
  }
};

export const getAnnouncements = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userRole = req.user.role;
    let query: any = {};

    // Base filtering: don't show expired to non-admins
    const now = new Date();
    const expiryFilter = {
      $or: [
        { expiresAt: { $exists: false } },
        { expiresAt: null },
        { expiresAt: { $gt: now } }
      ]
    };

    if (userRole === 'SuperAdmin' || userRole === 'HRAdmin') {
      // HR/SuperAdmin can see all, but perhaps apply filters from query
      if (req.query.status) query.status = req.query.status;
      if (req.query.category) query.category = req.query.category;
      if (req.query.priority) query.priority = req.query.priority;
    } else {
      // Employees and Managers can only see Published, non-expired announcements that target them
      query.status = 'Published';
      query = { ...query, ...expiryFilter };

      // Determine audience conditions
      const audienceConditions: any[] = [];
      audienceConditions.push({ targetAudience: 'All Employees' });

      if (userRole === 'Employee') {
        audienceConditions.push({ targetAudience: 'Employees' });
      } else if (userRole === 'Manager') {
        audienceConditions.push({ targetAudience: 'Managers' });
      }

      // Department matching
      const user = await User.findById(req.user.id).select('department');
      if (user?.department) {
        audienceConditions.push({
          targetAudience: 'Specific Department',
          targetDepartment: user.department
        });
      }

      // Project matching
      const userProjects = await Project.find({
        $or: [{ teamMembers: req.user.id }, { managerId: req.user.id }]
      }).select('_id');
      const projectIds = userProjects.map(p => p._id);
      if (projectIds.length > 0) {
        audienceConditions.push({
          targetAudience: 'Specific Project Team',
          targetProjectId: { $in: projectIds }
        });
      }

      query.$or = audienceConditions;
      
      if (req.query.category) query.category = req.query.category;
      if (req.query.priority) query.priority = req.query.priority;
    }

    const announcements = await Announcement.find(query)
      .populate('publishedBy', 'firstName lastName')
      .populate('targetProjectId', 'name')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: announcements.length,
      data: announcements,
    });
  } catch (error) {
    next(error);
  }
};

export const getAnnouncementById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const announcement = await Announcement.findById(req.params.id)
      .populate('publishedBy', 'firstName lastName')
      .populate('targetProjectId', 'name');

    if (!announcement) {
      return next(new AppError('Announcement not found', 404));
    }

    const userRole = req.user.role;
    if (userRole !== 'SuperAdmin' && userRole !== 'HRAdmin') {
      if (announcement.status !== 'Published') {
        return next(new AppError('Not authorized to view this announcement', 403));
      }
      if (announcement.expiresAt && announcement.expiresAt <= new Date()) {
        return next(new AppError('This announcement has expired', 404));
      }
      let isAllowedAudience = announcement.targetAudience === 'All Employees';
      if (userRole === 'Employee' && announcement.targetAudience === 'Employees') {
        isAllowedAudience = true;
      } else if (userRole === 'Manager' && announcement.targetAudience === 'Managers') {
        isAllowedAudience = true;
      } else if (announcement.targetAudience === 'Specific Department') {
        const user = await User.findById(req.user.id).select('department');
        if (user?.department && announcement.targetDepartment === user.department) {
          isAllowedAudience = true;
        }
      } else if (announcement.targetAudience === 'Specific Project Team' && announcement.targetProjectId) {
        const project = await Project.findOne({
          _id: announcement.targetProjectId,
          $or: [{ teamMembers: req.user.id }, { managerId: req.user.id }],
        }).select('_id');
        if (project) {
          isAllowedAudience = true;
        }
      }
      if (!isAllowedAudience) {
        return next(new AppError('Not authorized to view this announcement', 403));
      }
    }

    res.status(200).json({
      success: true,
      data: announcement,
    });
  } catch (error) {
    next(error);
  }
};

export const updateAnnouncement = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const existingAnnouncement = await Announcement.findById(req.params.id);
    if (!existingAnnouncement) {
      return next(new AppError('Announcement not found', 404));
    }

    const {
      title,
      summary,
      content,
      category,
      priority,
      targetAudience,
      targetDepartment,
      targetProjectId,
      status,
      expiresAt,
    } = req.body;

    const errors: Record<string, string> = {};
    const updates: Record<string, any> = {};

    if (title !== undefined) {
      const titleResult = validateAnnouncementTitleInput(title);
      if (titleResult.error) {
        errors.title = titleResult.error;
      } else {
        updates.title = titleResult.normalized;
      }
    }

    if (summary !== undefined) {
      const summaryResult = validateAnnouncementSummaryInput(summary);
      if (summaryResult.error) {
        errors.summary = summaryResult.error;
      } else {
        updates.summary = summaryResult.normalized;
      }
    }

    if (content !== undefined) {
      const contentResult = validateAnnouncementContentInput(content);
      if (contentResult.error) {
        errors.content = contentResult.error;
      } else {
        updates.content = contentResult.normalized;
      }
    }

    if (category !== undefined) {
      if (
        !category ||
        typeof category !== 'string' ||
        !ALLOWED_ANNOUNCEMENT_CATEGORIES.includes(category)
      ) {
        errors.category = 'Please select a valid category';
      } else {
        updates.category = category;
      }
    }

    if (priority !== undefined) {
      if (
        !priority ||
        typeof priority !== 'string' ||
        !ALLOWED_ANNOUNCEMENT_PRIORITIES.includes(priority)
      ) {
        errors.priority = 'Please select a valid priority (Normal, Important, or Urgent)';
      } else {
        updates.priority = priority;
      }
    }

    if (targetAudience !== undefined) {
      if (
        !targetAudience ||
        typeof targetAudience !== 'string' ||
        !ALLOWED_CREATE_TARGET_AUDIENCES.includes(targetAudience)
      ) {
        errors.targetAudience = 'Please select a valid target audience';
      } else {
        updates.targetAudience = targetAudience;
      }
    }

    if (targetDepartment !== undefined) updates.targetDepartment = targetDepartment;
    if (targetProjectId !== undefined) updates.targetProjectId = targetProjectId;

    if (expiresAt !== undefined) {
      const expiryResult = validateAnnouncementExpiryInput(expiresAt);
      if (expiryResult.error) {
        errors.expiresAt = expiryResult.error;
      } else {
        updates.expiresAt = expiryResult.normalized ?? null;
      }
    }

    if (status !== undefined) {
      if (typeof status !== 'string' || !ALLOWED_UPDATE_STATUSES.includes(status)) {
        errors.status = 'Status must be Draft, Published, or Archived';
      } else {
        updates.status = status;
        if (status === 'Published' && existingAnnouncement.status !== 'Published') {
          updates.publishedAt = new Date();
        }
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

    const announcement = await Announcement.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });

    res.status(200).json({
      success: true,
      data: announcement,
      message: 'Announcement updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const deleteAnnouncement = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const announcement = await Announcement.findByIdAndDelete(req.params.id);

    if (!announcement) {
      return next(new AppError('Announcement not found', 404));
    }

    // Optionally delete related notifications
    await Notification.deleteMany({ relatedAnnouncementId: req.params.id });

    res.status(200).json({
      success: true,
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export const archiveAnnouncement = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const announcement = await Announcement.findByIdAndUpdate(req.params.id, { status: 'Archived' }, { new: true });

    if (!announcement) {
      return next(new AppError('Announcement not found', 404));
    }

    res.status(200).json({
      success: true,
      data: announcement,
    });
  } catch (error) {
    next(error);
  }
};
