import { Request, Response, NextFunction } from 'express';
import { Event } from '../models/event.model';
import { Notification } from '../models/notification.model';
import { User } from '../models/user.model';
import { AppError } from '../utils/error';

const determineEventStatus = (event: any) => {
  if (event.status === 'Cancelled' || event.status === 'Postponed') {
    return event.status;
  }

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const eventStart = new Date(event.eventDate);
  eventStart.setHours(0, 0, 0, 0);

  if (eventStart.getTime() > now.getTime()) {
    return 'Upcoming';
  } else if (eventStart.getTime() === now.getTime()) {
    return 'Today';
  } else {
    return 'Completed';
  }
};

// Helper to calculate target users for notifications
const getTargetUserIds = async (event: any): Promise<string[]> => {
  let userQuery: any = { status: 'Active' };
  
  switch (event.targetAudience) {
    case 'All Internal Users':
    case 'All Employees':
      userQuery.role = { $in: ['Employee', 'Manager', 'HRAdmin', 'SuperAdmin'] };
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
      if (event.targetDepartment) {
        userQuery.departmentId = event.targetDepartment;
      }
      break;
    default:
      return [];
  }
  
  const users = await User.find(userQuery).select('_id');
  return users.map(u => u._id.toString());
};

const ALLOWED_EVENT_CATEGORIES = [
  'Company Event',
  'Meeting',
  'Training',
  'Workshop',
  'Holiday',
  'Birthday',
  'Work Anniversary',
  'Other',
];

const ALLOWED_TARGET_AUDIENCES = [
  'All Internal Users',
  'All Employees',
  'Employees',
  'Managers',
  'HR Admins',
  'Specific Department',
];

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const hasValidAlphabeticWord = (text: string): boolean => {
  const words = text.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.some(
    (w) =>
      /^[A-Za-z]{2,}$/.test(w) &&
      /[aeiouyAEIOUY]/.test(w) &&
      !/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w)
  );
};

const validateEventTitleInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Event Title is required', normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Event Title cannot be empty or contain only spaces'
          : 'Event Title is required',
      normalized: '',
    };
  }

  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z0-9 ,.:;'"()&/!?-]+$/.test(normalized)) {
    return {
      error:
        'Event Title can only contain letters, numbers, spaces, and standard punctuation',
      normalized,
    };
  }
  if (!/[A-Za-z]/.test(normalized)) {
    return {
      error: /^\d+$/.test(normalized)
        ? 'Event Title cannot contain numbers only; it must include at least one letter'
        : 'Event Title must contain at least one alphabetic character',
      normalized,
    };
  }
  if (!/^[A-Za-z0-9]/.test(normalized) || /[-,:;&/]$/.test(normalized)) {
    return {
      error:
        'Event Title must start with a letter or number and cannot end with trailing punctuation',
      normalized,
    };
  }
  if (/([.,:;'"()&/!?-])\1+/.test(normalized) || /-\s*-/.test(normalized)) {
    return {
      error: 'Event Title cannot contain repeated or consecutive punctuation',
      normalized,
    };
  }
  if (/([A-Za-z])\1{2,}/i.test(normalized)) {
    return {
      error: 'Event Title must contain meaningful text without repeated random characters',
      normalized,
    };
  }
  if (!hasValidAlphabeticWord(normalized)) {
    return {
      error: 'Event Title must contain at least one valid word with alphabetic characters',
      normalized,
    };
  }
  if (normalized.length < 3) {
    return { error: 'Event Title must be at least 3 characters', normalized };
  }
  if (normalized.length > 100) {
    return { error: 'Event Title cannot exceed 100 characters', normalized };
  }

  return { normalized };
};

const validateEventDescriptionInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Description is required', normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Description cannot be empty or contain only spaces'
          : 'Description is required',
      normalized: '',
    };
  }

  const normalized = value
    .trim()
    .replace(/[^\S\r\n]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n');

  if (!/[A-Za-z]/.test(normalized)) {
    if (/^-?\d+(\.\d+)?$/.test(normalized)) {
      return {
        error: 'Description cannot contain numbers only; it must include meaningful text',
        normalized,
      };
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return {
        error: 'Description cannot contain special characters alone; it must include meaningful text',
        normalized,
      };
    }
    return { error: 'Description must contain at least one alphabetic character', normalized };
  }

  if (/([A-Za-z])\1{2,}/i.test(normalized) && !hasValidAlphabeticWord(normalized)) {
    return { error: 'Description must contain meaningful text', normalized };
  }

  if (!hasValidAlphabeticWord(normalized)) {
    return { error: 'Description must contain at least one valid word', normalized };
  }

  if (normalized.length > 1000) {
    return { error: 'Description cannot exceed 1000 characters', normalized };
  }

  return { normalized };
};

const validateEventLocationInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: '' };
  }
  if (typeof value !== 'string') {
    return { error: 'Location must be a valid text value', normalized: '' };
  }
  if (value.trim().length === 0) {
    return { error: 'Location cannot contain only spaces', normalized: '' };
  }
  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!/[A-Za-z0-9]/.test(normalized)) {
    return { error: 'Location cannot contain special characters alone', normalized };
  }
  if (normalized.length > 150) {
    return { error: 'Location cannot exceed 150 characters', normalized };
  }
  return { normalized };
};

const validateMeetingLinkInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: '' };
  }
  if (typeof value !== 'string') {
    return { error: 'Meeting Link must be a valid URL', normalized: '' };
  }
  if (value.trim().length === 0) {
    return { error: 'Meeting Link cannot contain only spaces', normalized: '' };
  }
  const trimmed = value.trim();
  if (/\s/.test(trimmed)) {
    return { error: 'Meeting Link cannot contain spaces', normalized: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    const hasValidHost =
      Boolean(parsed.hostname) &&
      (parsed.hostname.includes('.') || parsed.hostname === 'localhost');
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !hasValidHost) {
      return { error: 'Meeting Link must be a valid HTTP or HTTPS URL', normalized: trimmed };
    }
    return { normalized: trimmed };
  } catch {
    return { error: 'Meeting Link must be a valid HTTP or HTTPS URL', normalized: trimmed };
  }
};

const validateMaxParticipantsInput = (
  value: unknown
): { error?: string; normalized?: number } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: undefined };
  }
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 1) {
      return { error: 'Maximum Participants must be a positive whole number' };
    }
    return { normalized: value };
  }
  if (typeof value !== 'string') {
    return { error: 'Maximum Participants must be a positive whole number' };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { error: 'Maximum Participants cannot contain only spaces' };
  }
  if (!/^[1-9]\d*$/.test(trimmed)) {
    return {
      error:
        'Maximum Participants must be a positive whole number (no zero, negatives, decimals, or special characters)',
    };
  }
  return { normalized: Number(trimmed) };
};

const validateSuggestedTalentsInput = (
  value: unknown
): { error?: string; normalized: string[] } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: [] };
  }

  let items: string[];
  if (Array.isArray(value)) {
    if (value.length === 0) return { normalized: [] };
    if (!value.every((v) => typeof v === 'string')) {
      return { error: 'Suggested Talents must be valid text values', normalized: [] };
    }
    items = value;
  } else if (typeof value === 'string') {
    if (value.trim().length === 0) {
      return { error: 'Suggested Talents cannot contain only spaces', normalized: [] };
    }
    items = value.split(',');
  } else {
    return { error: 'Invalid Suggested Talents format', normalized: [] };
  }

  const normalizedList: string[] = [];
  const seen = new Set<string>();

  for (const raw of items) {
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      return {
        error: 'Suggested Talents cannot contain empty entries (remove extra commas)',
        normalized: [],
      };
    }
    if (!/^[A-Za-z0-9 .+#/-]+$/.test(cleaned)) {
      return {
        error: `Invalid talent "${cleaned}": unsupported symbols are not allowed`,
        normalized: [],
      };
    }
    if (!/[A-Za-z]/.test(cleaned) || !hasValidAlphabeticWord(cleaned)) {
      return {
        error: `Invalid talent "${cleaned}": must be a meaningful talent name`,
        normalized: [],
      };
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      return { error: `Duplicate talent "${cleaned}" is not allowed`, normalized: [] };
    }
    seen.add(key);
    normalizedList.push(cleaned);
  }

  return { normalized: normalizedList };
};

const getNormalizedDate = (dateInput: string | Date): Date => {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    const [year, month, day] = dateInput.trim().split('-').map(Number);
    const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month - 1 ||
      parsed.getDate() !== day
    ) {
      return new Date(NaN);
    }
    return parsed;
  }
  const d = new Date(dateInput);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const createEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      title,
      description,
      category,
      targetAudience,
      targetDepartment,
      eventDate,
      startTime,
      endTime,
      location,
      meetingLink,
      maxParticipants,
      registrationDeadline,
      suggestedTalents,
    } = req.body;

    const errors: Record<string, string> = {};

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const titleResult = validateEventTitleInput(title);
    if (titleResult.error) {
      errors.title = titleResult.error;
    } else {
      const duplicateTitle = await Event.findOne({
        title: { $regex: new RegExp(`^${escapeRegex(titleResult.normalized)}$`, 'i') },
        status: { $nin: ['Cancelled', 'Completed'] },
        eventDate: { $gte: today },
      });
      if (duplicateTitle) {
        errors.title = 'An active or upcoming event with this title already exists';
      }
    }

    const descResult = validateEventDescriptionInput(description);
    if (descResult.error) {
      errors.description = descResult.error;
    }

    if (!category || typeof category !== 'string' || !ALLOWED_EVENT_CATEGORIES.includes(category)) {
      errors.category = 'Please select a valid category';
    }

    if (
      !targetAudience ||
      typeof targetAudience !== 'string' ||
      !ALLOWED_TARGET_AUDIENCES.includes(targetAudience)
    ) {
      errors.targetAudience = 'Please select a valid target audience';
    }

    let eventDateNormalized: Date | null = null;
    if (!eventDate) {
      errors.eventDate = 'Event Date is required';
    } else {
      const parsed = getNormalizedDate(eventDate);
      if (isNaN(parsed.getTime())) {
        errors.eventDate = 'Invalid Event Date';
      } else if (parsed.getTime() < today.getTime()) {
        errors.eventDate = 'Event Date cannot be in the past';
      } else {
        eventDateNormalized = parsed;
      }
    }

    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
    const cleanStartTime = typeof startTime === 'string' ? startTime.trim() : '';
    const cleanEndTime = typeof endTime === 'string' ? endTime.trim() : '';

    if (cleanStartTime && !timeRegex.test(cleanStartTime)) {
      errors.startTime = 'Invalid Start Time format';
    }
    if (cleanEndTime && !timeRegex.test(cleanEndTime)) {
      errors.endTime = 'Invalid End Time format';
    }
    if (
      cleanStartTime &&
      cleanEndTime &&
      !errors.startTime &&
      !errors.endTime &&
      cleanEndTime <= cleanStartTime
    ) {
      errors.endTime = 'End Time must be later than Start Time';
    }

    const locationResult = validateEventLocationInput(location);
    if (locationResult.error) {
      errors.location = locationResult.error;
    }

    const linkResult = validateMeetingLinkInput(meetingLink);
    if (linkResult.error) {
      errors.meetingLink = linkResult.error;
    }

    const maxPartResult = validateMaxParticipantsInput(maxParticipants);
    if (maxPartResult.error) {
      errors.maxParticipants = maxPartResult.error;
    }

    let regDeadlineNormalized: Date | undefined = undefined;
    if (registrationDeadline !== undefined && registrationDeadline !== null && registrationDeadline !== '') {
      const parsedDeadline = getNormalizedDate(registrationDeadline);
      if (isNaN(parsedDeadline.getTime())) {
        errors.registrationDeadline = 'Invalid Registration Deadline';
      } else if (parsedDeadline.getTime() < today.getTime()) {
        errors.registrationDeadline = 'Registration Deadline cannot be in the past';
      } else if (eventDateNormalized && parsedDeadline.getTime() > eventDateNormalized.getTime()) {
        errors.registrationDeadline = 'Registration Deadline cannot be later than the Event Date';
      } else {
        regDeadlineNormalized = parsedDeadline;
      }
    }

    const talentsResult = validateSuggestedTalentsInput(suggestedTalents);
    if (talentsResult.error) {
      errors.suggestedTalents = talentsResult.error;
    }

    if (Object.keys(errors).length > 0) {
      const firstError = Object.values(errors)[0];
      return res.status(400).json({
        success: false,
        message: firstError,
        error: firstError,
        errors,
      });
    }

    const event = await Event.create({
      title: titleResult.normalized,
      description: descResult.normalized,
      category,
      targetAudience,
      targetDepartment: targetDepartment || undefined,
      eventDate: eventDateNormalized!,
      startTime: cleanStartTime || undefined,
      endTime: cleanEndTime || undefined,
      location: locationResult.normalized || undefined,
      meetingLink: linkResult.normalized || undefined,
      maxParticipants: maxPartResult.normalized,
      registrationDeadline: regDeadlineNormalized,
      suggestedTalents: talentsResult.normalized,
      organizerId: req.user.id,
    });

    res.status(201).json({
      success: true,
      data: event,
      message: 'Event created and published successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const publishEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) {
      return next(new AppError('Event not found', 404));
    }

    if (event.status === 'Cancelled') {
      return next(new AppError('Cannot publish a cancelled event', 400));
    }

    const targetUserIds = await getTargetUserIds(event);
    const notifications = targetUserIds.map(userId => ({
      userId,
      type: 'Event',
      title: `📢 New Event: ${event.title}`,
      message: `📅 Date: ${new Date(event.eventDate).toLocaleDateString()}`,
    }));

    if (notifications.length > 0) {
      await Notification.insertMany(notifications);
      
      event.hasInvitedParticipants = true;
      await event.save();
    }

    res.status(200).json({
      success: true,
      message: 'Event published and notifications sent.',
    });
  } catch (error) {
    next(error);
  }
};

export const getEvents = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userRole = req.user.role;
    let query: any = {};

    if (userRole === 'SuperAdmin' || userRole === 'HRAdmin') {
      // Admins see all events
    } else {
      // Employees / Managers see only events targeting them
      const audienceConditions: any[] = [];
      audienceConditions.push({ targetAudience: 'All Internal Users' });
      audienceConditions.push({ targetAudience: 'All Employees' });

      if (userRole === 'Employee') {
        audienceConditions.push({ targetAudience: 'Employees' });
      } else if (userRole === 'Manager') {
        audienceConditions.push({ targetAudience: 'Managers' });
      }

      // Department matching
      const user = await User.findById(req.user.id).select('departmentId');
      if (user?.departmentId) {
        audienceConditions.push({
          targetAudience: 'Specific Department',
          targetDepartment: user.departmentId.toString()
        });
      }

      query.$or = audienceConditions;
    }

    // Apply optional category or status filters passed via query params
    if (req.query.category) query.category = req.query.category;
    
    // Notice: if client asks for a specific status, we won't strictly enforce it at the DB level 
    // if we are dynamically calculating it, but for 'Cancelled', we can query it directly.
    if (req.query.status === 'Cancelled') {
      query.status = 'Cancelled';
    } else if (req.query.status) {
      // We will filter in memory for dynamic statuses
    }

    let events = await Event.find(query)
      .populate('organizerId', 'firstName lastName profileImage')
      .sort({ eventDate: 1 });

    // Format output with dynamically calculated statuses
    const formattedEvents = events.map(evt => {
      const eObj = evt.toObject();
      eObj.status = determineEventStatus(eObj);
      return eObj;
    });

    // If client requested a specific dynamic status, filter in memory
    let filteredEvents = formattedEvents;
    if (req.query.status && req.query.status !== 'Cancelled') {
      filteredEvents = formattedEvents.filter(e => e.status === req.query.status);
    }

    res.status(200).json({
      success: true,
      count: filteredEvents.length,
      data: filteredEvents,
    });
  } catch (error) {
    next(error);
  }
};

export const getEventById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const event = await Event.findById(req.params.id)
      .populate('organizerId', 'firstName lastName profileImage');

    if (!event) {
      return next(new AppError('Event not found', 404));
    }

    const eventObj = event.toObject();
    eventObj.status = determineEventStatus(eventObj);

    res.status(200).json({
      success: true,
      data: eventObj,
    });
  } catch (error) {
    next(error);
  }
};

export const updateEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { notifyParticipants, ...updateData } = req.body;
    updateData.updatedBy = req.user.id;
    
    const existingEvent = await Event.findById(req.params.id);
    if (!existingEvent) {
      return next(new AppError('Event not found', 404));
    }

    const event = await Event.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    });

    if (!event) {
      return next(new AppError('Event not found', 404));
    }

    if (notifyParticipants) {
      const targetUserIds = await getTargetUserIds(event);
      const notifications = targetUserIds.map(userId => ({
        userId,
        type: 'Event',
        title: `🔄 Event Updated: ${event.title}`,
        message: `An event you are invited to has been updated. 📅 Date: ${new Date(event.eventDate).toLocaleDateString()}`,
      }));

      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
      }
    }

    res.status(200).json({
      success: true,
      data: event,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const event = await Event.findByIdAndDelete(req.params.id);

    if (!event) {
      return next(new AppError('Event not found', 404));
    }

    res.status(200).json({
      success: true,
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export const cancelEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const event = await Event.findByIdAndUpdate(req.params.id, { status: 'Cancelled' }, { new: true });

    if (!event) {
      return next(new AppError('Event not found', 404));
    }

    res.status(200).json({
      success: true,
      data: event,
    });
  } catch (error) {
    next(error);
  }
};

export const postponeEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { newDate, reason } = req.body;
    
    if (!newDate) {
      return next(new AppError('New date is required to postpone an event', 400));
    }

    const newDateNormalized = getNormalizedDate(newDate);
    if (isNaN(newDateNormalized.getTime())) {
      return res.status(400).json({
        success: false,
        message: 'Invalid New Date',
        error: 'Invalid New Date',
      });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (newDateNormalized.getTime() < today.getTime()) {
      return res.status(400).json({
        success: false,
        message: 'New Date cannot be in the past',
        error: 'New Date cannot be in the past',
      });
    }

    const event = await Event.findById(req.params.id);

    if (!event) {
      return next(new AppError('Event not found', 404));
    }

    // Save history
    if (!event.postponementHistory) {
      event.postponementHistory = [];
    }
    
    event.postponementHistory.push({
      previousDate: event.eventDate,
      reason: reason || '',
      postponedAt: new Date()
    });

    event.eventDate = new Date(newDate);
    event.status = 'Postponed';

    await event.save();

    res.status(200).json({
      success: true,
      data: event,
    });
  } catch (error) {
    next(error);
  }
};

export const inviteToEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userIds } = req.body;
    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return next(new AppError('Please provide an array of userIds to invite', 400));
    }

    const event = await Event.findById(req.params.id);
    if (!event) {
      return next(new AppError('Event not found', 404));
    }

    const notifications = userIds.map(userId => ({
      userId,
      type: 'Event',
      title: `🎟️ You're Invited: ${event.title}`,
      message: `You've been specially invited to participate! 📅 Date: ${new Date(event.eventDate).toLocaleDateString()}`,
    }));

    await Notification.insertMany(notifications);
    
    event.hasInvitedParticipants = true;
    await event.save();

    res.status(200).json({
      success: true,
      message: `Successfully invited ${userIds.length} employees`,
    });
  } catch (error) {
    next(error);
  }
};
