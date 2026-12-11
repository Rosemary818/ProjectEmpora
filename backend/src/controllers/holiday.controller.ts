import { Request, Response, NextFunction } from 'express';
import { Holiday } from '../models/holiday.model';
import { Notification } from '../models/notification.model';
import { User } from '../models/user.model';
import { AppError } from '../utils/error';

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

const validateHolidayNameInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Holiday name is required', normalized: '' };
  }

  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Holiday name cannot be empty or contain only spaces'
          : 'Holiday name is required',
      normalized: '',
    };
  }

  const normalized = value.trim().replace(/\s+/g, ' ');

  if (!/^[A-Za-z0-9 ,.:;'"()&/!?-]+$/.test(normalized)) {
    return {
      error:
        'Holiday name can only contain letters, numbers, spaces, and standard punctuation',
      normalized,
    };
  }

  if (!/[A-Za-z]/.test(normalized)) {
    return {
      error: /^\d+$/.test(normalized)
        ? 'Holiday name cannot contain numbers only; it must include at least one letter'
        : 'Holiday name must contain at least one alphabetic character',
      normalized,
    };
  }

  if (!/^[A-Za-z0-9]/.test(normalized) || /[-,:;&/]$/.test(normalized)) {
    return {
      error:
        'Holiday name must start with a letter or number and cannot end with trailing punctuation',
      normalized,
    };
  }

  if (/([.,:;'"()&/!?-])\1+/.test(normalized) || /-\s*-/.test(normalized)) {
    return {
      error: 'Holiday name cannot contain repeated or consecutive punctuation',
      normalized,
    };
  }

  if (normalized.length < 2) {
    return { error: 'Holiday name must be at least 2 characters', normalized };
  }

  if (normalized.length > 100) {
    return { error: 'Holiday name cannot exceed 100 characters', normalized };
  }

  if (/([A-Za-z])\1{2,}/i.test(normalized)) {
    return {
      error: 'Holiday name must contain meaningful text without repeated random characters',
      normalized,
    };
  }

  const words = normalized.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const hasValidWord = words.some(
    (w) =>
      /^[A-Za-z]{2,}$/.test(w) &&
      /[aeiouyAEIOUY]/.test(w) &&
      !/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w)
  );

  if (!hasValidWord) {
    return {
      error: 'Holiday name must contain at least one valid word with alphabetic characters',
      normalized,
    };
  }

  return { normalized };
};

const validateHolidayDescriptionInput = (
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

  if (normalized.length > 250) {
    return { error: 'Description cannot exceed 250 characters', normalized };
  }

  return { normalized };
};

const notifyAllUsers = async (title: string, message: string) => {
  const users = await User.find({ status: 'Active' }).select('_id');
  const notifications = users.map(user => ({
    userId: user._id,
    type: 'Holiday',
    title,
    message,
  }));
  if (notifications.length > 0) {
    await Notification.insertMany(notifications);
  }
};

export const createHoliday = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, date, description } = req.body;

    const errors: Record<string, string> = {};

    const nameResult = validateHolidayNameInput(name);
    if (nameResult.error) {
      errors.name = nameResult.error;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const parsedDate = parseNormalizedDate(date);
    if (!date) {
      errors.date = 'Holiday date is required';
    } else if (!parsedDate) {
      errors.date = 'Please select a valid date';
    } else if (parsedDate.getTime() < today.getTime()) {
      errors.date = 'Holiday date cannot be in the past. Please select today or a future date';
    }

    const descResult = validateHolidayDescriptionInput(description);
    if (descResult.error) {
      errors.description = descResult.error;
    }

    if (!errors.name && parsedDate && !errors.date) {
      const dayStart = new Date(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate(), 0, 0, 0, 0);
      const dayEnd = new Date(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate(), 23, 59, 59, 999);
      const existingHoliday = await Holiday.findOne({
        name: { $regex: new RegExp(`^${escapeRegex(nameResult.normalized)}$`, 'i') },
        date: { $gte: dayStart, $lte: dayEnd },
      });
      if (existingHoliday) {
        errors.name = 'A holiday with this name already exists on the selected date';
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

    const holiday = await Holiday.create({
      name: nameResult.normalized,
      date: parsedDate!,
      description: descResult.normalized,
      createdBy: req.user.id,
    });

    await notifyAllUsers(
      `🎉 New Holiday Added: ${holiday.name}`,
      `A new holiday is scheduled for ${new Date(holiday.date).toLocaleDateString()}`
    );

    res.status(201).json({
      success: true,
      data: holiday,
      message: 'Holiday added successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const getHolidays = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const holidays = await Holiday.find().sort({ date: 1 });
    res.status(200).json({
      success: true,
      count: holidays.length,
      data: holidays,
    });
  } catch (error) {
    next(error);
  }
};

export const updateHoliday = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const existing = await Holiday.findById(req.params.id);
    if (!existing) {
      return next(new AppError('Holiday not found', 404));
    }

    const { name, date, description } = req.body;
    const errors: Record<string, string> = {};
    const updates: Record<string, any> = {};

    if (name !== undefined) {
      const nameResult = validateHolidayNameInput(name);
      if (nameResult.error) {
        errors.name = nameResult.error;
      } else {
        updates.name = nameResult.normalized;
      }
    }

    let checkDate: Date = existing.date;
    if (date !== undefined) {
      const parsedDate = parseNormalizedDate(date);
      if (!parsedDate) {
        errors.date = 'Please select a valid date';
      } else {
        updates.date = parsedDate;
        checkDate = parsedDate;
      }
    }

    if (description !== undefined) {
      const descResult = validateHolidayDescriptionInput(description);
      if (descResult.error) {
        errors.description = descResult.error;
      } else {
        updates.description = descResult.normalized;
      }
    }

    const checkName = updates.name ?? existing.name;
    if (!errors.name && !errors.date) {
      const dayStart = new Date(checkDate.getFullYear(), checkDate.getMonth(), checkDate.getDate(), 0, 0, 0, 0);
      const dayEnd = new Date(checkDate.getFullYear(), checkDate.getMonth(), checkDate.getDate(), 23, 59, 59, 999);
      const duplicate = await Holiday.findOne({
        _id: { $ne: req.params.id },
        name: { $regex: new RegExp(`^${escapeRegex(checkName)}$`, 'i') },
        date: { $gte: dayStart, $lte: dayEnd },
      });
      if (duplicate) {
        errors.name = 'A holiday with this name already exists on the selected date';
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

    const holiday = await Holiday.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });

    if (!holiday) {
      return next(new AppError('Holiday not found', 404));
    }

    await notifyAllUsers(
      `📅 Holiday Updated: ${holiday.name}`,
      `The holiday on ${new Date(holiday.date).toLocaleDateString()} has been updated.`
    );

    res.status(200).json({
      success: true,
      data: holiday,
      message: 'Holiday updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const deleteHoliday = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const holiday = await Holiday.findByIdAndDelete(req.params.id);

    if (!holiday) {
      return next(new AppError('Holiday not found', 404));
    }

    res.status(200).json({
      success: true,
      data: null,
    });
  } catch (error) {
    next(error);
  }
};
