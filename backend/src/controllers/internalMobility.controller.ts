import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { InternalOpportunity } from '../models/internalOpportunity.model';
import { InternalApplication } from '../models/internalApplication.model';
import { Department } from '../models/department.model';
import { Designation } from '../models/designation.model';
import { User } from '../models/user.model';
import { Project } from '../models/project.model';
import { Interview } from '../models/interview.model';
import { Notification } from '../models/notification.model';

const ALLOWED_EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship'];
const ALLOWED_OPPORTUNITY_STATUSES = ['Draft', 'Published', 'Closed'];
const MAX_VACANCIES = 100;
const MAX_EXPERIENCE_YEARS = 50;
const MAX_REQUIRED_SKILLS = 20;

const normalizeSingleLineSpaces = (value: string): string =>
  value.trim().replace(/\s+/g, ' ');

const normalizeMultilineText = (value: string): string =>
  value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/\s{2,}/g, ' '))
    .join('\n')
    .trim()
    .replace(/\n{3,}/g, '\n\n');

const hasMeaningfulWords = (text: string): boolean => {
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

const validateJobTitleInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Job title is required', normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Job title cannot be empty or contain only spaces'
          : 'Job title is required',
      normalized: '',
    };
  }

  const normalized = normalizeSingleLineSpaces(value);

  if (!/^[A-Za-z0-9 ,.:;'"()&/+?#!-]+$/.test(normalized)) {
    return {
      error:
        'Job title can only contain letters, numbers, spaces, and standard punctuation',
      normalized,
    };
  }
  if (!/[A-Za-z]/.test(normalized)) {
    return {
      error: /^\d+$/.test(normalized)
        ? 'Job title cannot contain numbers only; it must include at least one letter'
        : 'Job title must contain at least one alphabetic character',
      normalized,
    };
  }
  if (!/^[A-Za-z0-9]/.test(normalized) || /[-,:;&/]$/.test(normalized)) {
    return {
      error:
        'Job title must start with a letter or number and cannot end with trailing punctuation',
      normalized,
    };
  }
  if (/([.,:;'"()&/!?-])\1+/.test(normalized) || /-\s*-/.test(normalized)) {
    return {
      error: 'Job title cannot contain repeated or consecutive punctuation',
      normalized,
    };
  }
  if (hasRepeatedMeaninglessLetters(normalized)) {
    return {
      error: 'Job title must contain meaningful text without repeated random characters',
      normalized,
    };
  }
  if (!hasMeaningfulWords(normalized)) {
    return {
      error: 'Job title must contain meaningful text',
      normalized,
    };
  }
  if (normalized.length < 3) {
    return { error: 'Job title must be at least 3 characters', normalized };
  }
  if (normalized.length > 100) {
    return { error: 'Job title cannot exceed 100 characters', normalized };
  }

  return { normalized };
};

const validateVacanciesInput = (
  value: unknown
): { error?: string; normalized?: number } => {
  if (value === undefined || value === null || value === '') {
    return { error: 'Vacancies is required' };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      return { error: 'Vacancies must be a whole number' };
    }
    if (value < 1) {
      return { error: 'Vacancies must be at least 1' };
    }
    if (value > MAX_VACANCIES) {
      return { error: `Vacancies cannot exceed ${MAX_VACANCIES}` };
    }
    return { normalized: value };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return { error: 'Vacancies is required' };
    }
    if (!/^\d+$/.test(trimmed)) {
      return { error: 'Vacancies must be a positive whole number' };
    }
    const num = Number(trimmed);
    if (num < 1) {
      return { error: 'Vacancies must be at least 1' };
    }
    if (num > MAX_VACANCIES) {
      return { error: `Vacancies cannot exceed ${MAX_VACANCIES}` };
    }
    return { normalized: num };
  }
  return { error: 'Vacancies must be a positive whole number' };
};

const validateExperienceInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || value === '') {
    return { error: 'Experience required is required', normalized: '' };
  }
  const str = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!str) {
    return { error: 'Experience required is required', normalized: '' };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    return {
      error: 'Experience must be a valid non-negative number (e.g., 0, 1.5, or 3)',
      normalized: str,
    };
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) {
    return { error: 'Experience cannot be negative', normalized: str };
  }
  if (num > MAX_EXPERIENCE_YEARS) {
    return { error: `Experience cannot exceed ${MAX_EXPERIENCE_YEARS} years`, normalized: str };
  }
  return { normalized: String(num) };
};

const validateRequiredSkillsInput = (
  value: unknown
): { error?: string; normalized: string[] } => {
  let rawEntries: string[] = [];

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { error: 'At least one required skill is required', normalized: [] };
    }
    rawEntries = value.map((item) => (typeof item === 'string' ? item : String(item ?? '')));
  } else if (typeof value === 'string') {
    if (!value.trim()) {
      return {
        error:
          value.length > 0
            ? 'Required skills cannot contain only spaces'
            : 'At least one required skill is required',
        normalized: [],
      };
    }
    rawEntries = value.split(',');
  } else {
    return { error: 'Required skills must be a valid list of skills', normalized: [] };
  }

  if (rawEntries.length > MAX_REQUIRED_SKILLS) {
    return { error: `You can specify at most ${MAX_REQUIRED_SKILLS} skills`, normalized: [] };
  }

  const normalized: string[] = [];
  const seen = new Set<string>();

  for (const entry of rawEntries) {
    const skill = entry.trim().replace(/\s+/g, ' ');
    if (!skill) {
      return {
        error: 'Skill entries cannot be empty (remove extra commas)',
        normalized: [],
      };
    }
    if (!/^[A-Za-z0-9 .+#/-]+$/.test(skill)) {
      return {
        error: `Invalid skill "${skill}". Use letters, numbers, spaces, or standard tech symbols (. + # / -)`,
        normalized: [],
      };
    }
    if (!/[A-Za-z]/.test(skill)) {
      return {
        error: `Skill "${skill}" must contain at least one alphabetic character`,
        normalized: [],
      };
    }
    if (
      /^-[^\s]*/.test(skill) ||
      /-\s*-/.test(skill) ||
      hasRepeatedMeaninglessLetters(skill) ||
      /^([bcdfghjkmnpqrstvwxyz])\1[a-z]/i.test(skill)
    ) {
      return {
        error: `Skill "${skill}" must be a valid skill name`,
        normalized: [],
      };
    }
    if (skill.length > 50) {
      return {
        error: `Skill "${skill}" cannot exceed 50 characters`,
        normalized: [],
      };
    }
    const key = skill.toLowerCase();
    if (seen.has(key)) {
      return {
        error: `Duplicate skill "${skill}" is not allowed`,
        normalized: [],
      };
    }
    seen.add(key);
    normalized.push(skill);
  }

  if (normalized.length === 0) {
    return { error: 'At least one required skill is required', normalized: [] };
  }

  return { normalized };
};

const validateDeadlineInput = (
  value: unknown
): { error?: string; normalized?: Date } => {
  if (value === undefined || value === null || value === '') {
    return { error: 'Application deadline is required' };
  }
  if (typeof value !== 'string' && !(value instanceof Date)) {
    return { error: 'Please select a valid application deadline' };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return { error: 'Application deadline is required' };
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
        return { error: 'Please enter a valid application deadline' };
      }
      if (parsedStart.getTime() < today.getTime()) {
        return { error: 'Application deadline cannot be in the past' };
      }
      return { normalized: new Date(year, month - 1, day, 23, 59, 59, 999) };
    }
  }

  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) {
    return { error: 'Please enter a valid application deadline' };
  }
  const parsedDay = new Date(parsed);
  parsedDay.setHours(0, 0, 0, 0);
  if (parsedDay.getTime() < today.getTime()) {
    return { error: 'Application deadline cannot be in the past' };
  }

  return { normalized: parsed };
};

const validateOpportunityTextAreaInput = (
  value: unknown,
  label: string,
  minLength: number,
  maxLength: number
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: `${label} is required`, normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? `${label} cannot be empty or contain only spaces`
          : `${label} is required`,
      normalized: '',
    };
  }

  const normalized = normalizeMultilineText(value);

  if (!/[A-Za-z]/.test(normalized)) {
    if (/^-?\d+(\.\d+)?$/.test(normalized)) {
      return {
        error: `${label} cannot contain numbers only; it must include meaningful text`,
        normalized,
      };
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return {
        error: `${label} cannot contain special characters alone; it must include meaningful text`,
        normalized,
      };
    }
    return {
      error: `${label} must contain at least one alphabetic character`,
      normalized,
    };
  }
  if (
    /^-[^\s]/.test(normalized) ||
    !/^[A-Za-z0-9"'(*•\[-]/.test(normalized) ||
    (normalized.startsWith('-') && !/^-\s+[A-Za-z0-9]/.test(normalized))
  ) {
    return {
      error: `${label} must begin with meaningful text`,
      normalized,
    };
  }
  if (/([A-Za-z])\1{3,}/i.test(normalized)) {
    return {
      error: `${label} must contain meaningful text without repeated random characters`,
      normalized,
    };
  }
  if (!hasMeaningfulWords(normalized)) {
    return {
      error: `${label} must contain meaningful text`,
      normalized,
    };
  }
  if (normalized.length < minLength) {
    return {
      error: `${label} must be at least ${minLength} characters`,
      normalized,
    };
  }
  if (normalized.length > maxLength) {
    return {
      error: `${label} cannot exceed ${maxLength.toLocaleString('en-US')} characters`,
      normalized,
    };
  }

  return { normalized };
};

// ==========================================
// HR ADMIN ENDPOINTS
// ==========================================

export const createOpportunity = async (req: Request, res: Response) => {
  try {
    const {
      title,
      departmentId,
      designationId,
      employmentType,
      vacancies,
      experienceRequired,
      requiredSkills,
      description,
      responsibilities,
      qualifications,
      deadline,
      status,
    } = req.body;

    const errors: Record<string, string> = {};

    const titleResult = validateJobTitleInput(title);
    if (titleResult.error) errors.title = titleResult.error;

    let validDepartment: any = null;
    if (!departmentId || typeof departmentId !== 'string' || !mongoose.Types.ObjectId.isValid(departmentId)) {
      errors.departmentId = 'Please select a valid department';
    } else {
      validDepartment = await Department.findById(departmentId);
      if (!validDepartment) {
        errors.departmentId = 'Selected department does not exist';
      } else if (validDepartment.status !== 'Active') {
        errors.departmentId = 'Selected department is not active';
      }
    }

    if (!designationId || typeof designationId !== 'string' || !mongoose.Types.ObjectId.isValid(designationId)) {
      errors.designationId = 'Please select a valid designation';
    } else {
      const validDesignation = await Designation.findById(designationId);
      if (!validDesignation) {
        errors.designationId = 'Selected designation does not exist';
      } else if (validDesignation.status !== 'Active') {
        errors.designationId = 'Selected designation is not active';
      } else if (
        validDepartment &&
        validDesignation.departmentId?.toString() !== validDepartment._id.toString()
      ) {
        errors.designationId = 'Selected designation does not belong to the chosen department';
      }
    }

    if (
      !employmentType ||
      typeof employmentType !== 'string' ||
      !ALLOWED_EMPLOYMENT_TYPES.includes(employmentType)
    ) {
      errors.employmentType = 'Please select a valid employment type';
    }

    const vacanciesResult = validateVacanciesInput(vacancies);
    if (vacanciesResult.error) errors.vacancies = vacanciesResult.error;

    const experienceResult = validateExperienceInput(experienceRequired);
    if (experienceResult.error) errors.experienceRequired = experienceResult.error;

    const skillsResult = validateRequiredSkillsInput(requiredSkills);
    if (skillsResult.error) errors.requiredSkills = skillsResult.error;

    const deadlineResult = validateDeadlineInput(deadline);
    if (deadlineResult.error) errors.deadline = deadlineResult.error;

    const resolvedStatus =
      status === undefined || status === null || status === '' ? 'Draft' : status;
    if (
      typeof resolvedStatus !== 'string' ||
      !ALLOWED_OPPORTUNITY_STATUSES.includes(resolvedStatus)
    ) {
      errors.status = 'Status must be Draft, Published, or Closed';
    }

    const descriptionResult = validateOpportunityTextAreaInput(description, 'Job description', 20, 10000);
    if (descriptionResult.error) errors.description = descriptionResult.error;

    const responsibilitiesResult = validateOpportunityTextAreaInput(responsibilities, 'Responsibilities', 10, 5000);
    if (responsibilitiesResult.error) errors.responsibilities = responsibilitiesResult.error;

    const qualificationsResult = validateOpportunityTextAreaInput(qualifications, 'Qualifications', 10, 5000);
    if (qualificationsResult.error) errors.qualifications = qualificationsResult.error;

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({
        success: false,
        message: Object.values(errors)[0],
        errors,
      });
    }

    const opportunity = new InternalOpportunity({
      title: titleResult.normalized,
      departmentId,
      designationId,
      employmentType,
      vacancies: vacanciesResult.normalized,
      experienceRequired: experienceResult.normalized,
      requiredSkills: skillsResult.normalized,
      description: descriptionResult.normalized,
      responsibilities: responsibilitiesResult.normalized,
      qualifications: qualificationsResult.normalized,
      deadline: deadlineResult.normalized,
      status: resolvedStatus,
    });
    await opportunity.save();
    res.status(201).json({
      success: true,
      data: opportunity,
      message: 'Internal opportunity created successfully',
    });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};

export const getOpportunitiesHR = async (req: Request, res: Response) => {
  try {
    const opportunities = await InternalOpportunity.find()
      .populate('departmentId', 'departmentName')
      .populate('designationId', 'designationName title')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: opportunities });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateOpportunity = async (req: Request, res: Response) => {
  try {
    const existingOpportunity = await InternalOpportunity.findById(req.params.id);
    if (!existingOpportunity) {
      return res.status(404).json({ success: false, message: 'Opportunity not found' });
    }

    const {
      title,
      departmentId,
      designationId,
      employmentType,
      vacancies,
      experienceRequired,
      requiredSkills,
      description,
      responsibilities,
      qualifications,
      deadline,
      status,
    } = req.body;

    const errors: Record<string, string> = {};
    const updates: Record<string, any> = {};

    if (title !== undefined) {
      const titleResult = validateJobTitleInput(title);
      if (titleResult.error) errors.title = titleResult.error;
      else updates.title = titleResult.normalized;
    }

    const effectiveDepartmentId =
      departmentId !== undefined ? departmentId : existingOpportunity.departmentId?.toString();
    const effectiveDesignationId =
      designationId !== undefined ? designationId : existingOpportunity.designationId?.toString();

    if (departmentId !== undefined) {
      if (!departmentId || typeof departmentId !== 'string' || !mongoose.Types.ObjectId.isValid(departmentId)) {
        errors.departmentId = 'Please select a valid department';
      } else {
        const validDepartment = await Department.findById(departmentId);
        if (!validDepartment) {
          errors.departmentId = 'Selected department does not exist';
        } else if (validDepartment.status !== 'Active') {
          errors.departmentId = 'Selected department is not active';
        } else {
          updates.departmentId = departmentId;
        }
      }
    }

    if (designationId !== undefined || departmentId !== undefined) {
      if (
        !effectiveDesignationId ||
        typeof effectiveDesignationId !== 'string' ||
        !mongoose.Types.ObjectId.isValid(effectiveDesignationId)
      ) {
        errors.designationId = 'Please select a valid designation';
      } else {
        const validDesignation = await Designation.findById(effectiveDesignationId);
        if (!validDesignation) {
          errors.designationId = 'Selected designation does not exist';
        } else if (validDesignation.status !== 'Active') {
          errors.designationId = 'Selected designation is not active';
        } else if (
          effectiveDepartmentId &&
          validDesignation.departmentId?.toString() !== effectiveDepartmentId.toString()
        ) {
          errors.designationId = 'Selected designation does not belong to the chosen department';
        } else if (designationId !== undefined) {
          updates.designationId = designationId;
        }
      }
    }

    if (employmentType !== undefined) {
      if (
        !employmentType ||
        typeof employmentType !== 'string' ||
        !ALLOWED_EMPLOYMENT_TYPES.includes(employmentType)
      ) {
        errors.employmentType = 'Please select a valid employment type';
      } else {
        updates.employmentType = employmentType;
      }
    }

    if (vacancies !== undefined) {
      const vacanciesResult = validateVacanciesInput(vacancies);
      if (vacanciesResult.error) errors.vacancies = vacanciesResult.error;
      else updates.vacancies = vacanciesResult.normalized;
    }

    if (experienceRequired !== undefined) {
      const experienceResult = validateExperienceInput(experienceRequired);
      if (experienceResult.error) errors.experienceRequired = experienceResult.error;
      else updates.experienceRequired = experienceResult.normalized;
    }

    if (requiredSkills !== undefined) {
      const skillsResult = validateRequiredSkillsInput(requiredSkills);
      if (skillsResult.error) errors.requiredSkills = skillsResult.error;
      else updates.requiredSkills = skillsResult.normalized;
    }

    if (deadline !== undefined) {
      const deadlineResult = validateDeadlineInput(deadline);
      if (deadlineResult.error) errors.deadline = deadlineResult.error;
      else updates.deadline = deadlineResult.normalized;
    }

    if (status !== undefined) {
      if (typeof status !== 'string' || !ALLOWED_OPPORTUNITY_STATUSES.includes(status)) {
        errors.status = 'Status must be Draft, Published, or Closed';
      } else {
        updates.status = status;
      }
    }

    if (description !== undefined) {
      const descriptionResult = validateOpportunityTextAreaInput(description, 'Job description', 20, 10000);
      if (descriptionResult.error) errors.description = descriptionResult.error;
      else updates.description = descriptionResult.normalized;
    }

    if (responsibilities !== undefined) {
      const responsibilitiesResult = validateOpportunityTextAreaInput(responsibilities, 'Responsibilities', 10, 5000);
      if (responsibilitiesResult.error) errors.responsibilities = responsibilitiesResult.error;
      else updates.responsibilities = responsibilitiesResult.normalized;
    }

    if (qualifications !== undefined) {
      const qualificationsResult = validateOpportunityTextAreaInput(qualifications, 'Qualifications', 10, 5000);
      if (qualificationsResult.error) errors.qualifications = qualificationsResult.error;
      else updates.qualifications = qualificationsResult.normalized;
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({
        success: false,
        message: Object.values(errors)[0],
        errors,
      });
    }

    const opportunity = await InternalOpportunity.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    res.status(200).json({
      success: true,
      data: opportunity,
      message: 'Internal opportunity updated successfully',
    });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};

export const deleteOpportunity = async (req: Request, res: Response) => {
  try {
    const opportunity = await InternalOpportunity.findById(req.params.id);
    if (!opportunity) {
      return res.status(404).json({ success: false, message: 'Opportunity not found' });
    }
    
    // Check if there are applications
    const appsCount = await InternalApplication.countDocuments({ opportunityId: opportunity._id });
    if (appsCount > 0) {
      return res.status(400).json({ success: false, message: 'Cannot delete opportunity with existing applications' });
    }

    await opportunity.deleteOne();
    res.status(200).json({ success: true, message: 'Opportunity deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getOpportunityApplicants = async (req: Request, res: Response) => {
  try {
    const applications = await InternalApplication.find({ opportunityId: req.params.id })
      .populate('employeeId', 'firstName lastName email employeeCode profileImage')
      .populate('currentDepartmentId', 'departmentName')
      .populate('currentDesignationId', 'title')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: applications });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getAllApplicationsHR = async (req: Request, res: Response) => {
  try {
    const applications = await InternalApplication.find()
      .populate('employeeId', 'firstName lastName email employeeCode profileImage')
      .populate('currentDepartmentId', 'departmentName')
      .populate('currentDesignationId', 'title')
      .populate('targetDepartmentId', 'departmentName')
      .populate('targetDesignationId', 'title')
      .populate('opportunityId', 'title location')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: applications });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateApplicationStatus = async (req: Request, res: Response) => {
  try {
    const { status, rejectionReason } = req.body;
    const application = await InternalApplication.findByIdAndUpdate(req.params.id, { status, rejectionReason }, { new: true });
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }
    res.status(200).json({ success: true, data: application });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};

export const scheduleInternalInterview = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const {
      round,
      interviewType,
      date,
      startTime,
      endTime,
      interviewer,
      interviewerId,
      meetingLink,
      venue,
      notes,
    } = req.body;

    if (!round || !interviewType || !date || !startTime || !endTime || !interviewer || !interviewerId) {
      return res.status(400).json({ success: false, error: 'Please provide all required fields' });
    }

    const application = await InternalApplication.findById(id).populate('opportunityId');
    if (!application) {
      return res.status(404).json({ success: false, error: 'Application not found' });
    }

    if (application.status !== 'Shortlisted') {
      return res.status(400).json({ success: false, error: 'Application must be Shortlisted before scheduling an interview' });
    }

    const interviewDate = new Date(date);
    if (interviewDate < new Date(new Date().setHours(0, 0, 0, 0))) {
      return res.status(400).json({ success: false, error: 'Interview date cannot be in the past' });
    }

    if (endTime <= startTime) {
      return res.status(400).json({ success: false, error: 'End time must be after start time' });
    }

    if (interviewType === 'Online' && !meetingLink) {
      return res.status(400).json({ success: false, error: 'Meeting Link is required for Online interviews' });
    }
    if (interviewType === 'Offline' && !venue) {
      return res.status(400).json({ success: false, error: 'Venue is required for Offline interviews' });
    }

    const interview = await Interview.create({
      applicationId: application._id,
      applicationModel: 'InternalApplication',
      candidateId: application.employeeId,
      opportunityId: application.opportunityId?._id || application.opportunityId,
      category: 'Internal Mobility',
      round,
      interviewType,
      date: interviewDate,
      startTime,
      endTime,
      interviewer,
      interviewerId,
      meetingLink,
      venue,
      notes,
      status: 'Scheduled',
    });

    application.status = 'Interview Scheduled';
    application.interviewId = interview._id;
    await application.save();

    await Notification.create({
      userId: application.employeeId,
      title: 'Internal Mobility Interview Scheduled',
      message: `Your ${round} interview for the internal transfer has been scheduled on ${interviewDate.toLocaleDateString()} at ${startTime}.`,
      type: 'General',
      isRead: false
    });

    await Notification.create({
      userId: interviewerId,
      title: 'New Internal Interview Assigned',
      message: `You have been assigned to conduct an internal mobility ${round} interview on ${interviewDate.toLocaleDateString()} at ${startTime}.`,
      type: 'General',
      isRead: false
    });

    res.status(201).json({ success: true, data: interview });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const confirmInternalTransfer = async (req: Request, res: Response) => {
  try {
    const application = await InternalApplication.findById(req.params.id).populate('opportunityId');
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    if (application.status !== 'Selected') {
      return res.status(400).json({ success: false, message: 'Application must be Selected before confirming transfer' });
    }

    const opportunity = application.opportunityId as any;

    const user = await User.findById(application.employeeId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    user.departmentId = application.targetDepartmentId;
    user.designationId = application.targetDesignationId;
    await user.save();

    application.status = 'Transfer Completed';
    await application.save();

    res.status(200).json({ success: true, message: 'Transfer confirmed successfully', data: user });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// EMPLOYEE ENDPOINTS
// ==========================================

export const getPublishedOpportunities = async (req: Request, res: Response) => {
  try {
    const currentDate = new Date();
    const opportunities = await InternalOpportunity.find({
      status: 'Published',
      deadline: { $gte: currentDate }
    })
      .populate('departmentId', 'departmentName')
      .populate('designationId', 'designationName title')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: opportunities });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const applyForOpportunity = async (req: Request, res: Response) => {
  try {
    const employeeId = (req as any).user.id;
    const { opportunityId, reason, relevantSkills, additionalComments } = req.body;

    const existingApp = await InternalApplication.findOne({ employeeId, opportunityId });
    if (existingApp) {
      return res.status(400).json({ success: false, message: 'You have already applied for this opportunity' });
    }

    const employee = await User.findById(employeeId);
    if (!employee || !employee.departmentId || !employee.designationId) {
      return res.status(400).json({ success: false, message: 'Employee profile is incomplete' });
    }

    const opportunity = await InternalOpportunity.findById(opportunityId);
    if (!opportunity) {
      return res.status(404).json({ success: false, message: 'Opportunity not found' });
    }

    if (opportunity.status !== 'Published') {
      return res.status(400).json({
        success: false,
        message:
          opportunity.status === 'Closed'
            ? 'This opportunity is closed and no longer accepting applications'
            : 'This opportunity is not open for applications',
      });
    }

    if (opportunity.deadline && new Date(opportunity.deadline).getTime() < Date.now()) {
      return res.status(400).json({
        success: false,
        message: 'Application deadline for this opportunity has passed',
      });
    }

    const application = new InternalApplication({
      employeeId,
      opportunityId,
      currentDepartmentId: employee.departmentId,
      currentDesignationId: employee.designationId,
      targetDepartmentId: opportunity.departmentId,
      targetDesignationId: opportunity.designationId,
      reason,
      relevantSkills,
      additionalComments,
      managerRecommendation: employee.role === 'Manager' ? 'Not Required' : 'Pending'
    });

    await application.save();
    res.status(201).json({ success: true, data: application });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};

export const getMyApplications = async (req: Request, res: Response) => {
  try {
    const employeeId = (req as any).user.id;
    const applications = await InternalApplication.find({ employeeId })
      .populate({
        path: 'opportunityId',
        populate: [
          { path: 'departmentId', select: 'departmentName' },
          { path: 'designationId', select: 'title' }
        ]
      })
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: applications });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const withdrawApplication = async (req: Request, res: Response) => {
  try {
    const employeeId = (req as any).user.id;
    const application = await InternalApplication.findOne({ _id: req.params.id, employeeId });
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }
    
    if (['Selected', 'Rejected', 'Withdrawn', 'Transfer Completed'].includes(application.status)) {
      return res.status(400).json({ success: false, message: `Cannot withdraw application that is ${application.status}` });
    }

    application.status = 'Withdrawn';
    await application.save();

    res.status(200).json({ success: true, data: application });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// ==========================================
// MANAGER ENDPOINTS
// ==========================================

export const getTeamApplications = async (req: Request, res: Response) => {
  try {
    const managerId = (req as any).user.id;
    
    // Find all employees managed by this manager using the Project logic (same as My Team)
    const projects = await Project.find({ managerId });
    const teamMemberIds = [...new Set(projects.flatMap(p => (p.teamMembers || []).map(id => id ? id.toString() : null).filter(Boolean)))];

    const applications = await InternalApplication.find({ employeeId: { $in: teamMemberIds } })
      .populate('employeeId', 'firstName lastName email employeeCode profileImage')
      .populate('currentDepartmentId', 'departmentName')
      .populate('currentDesignationId', 'title')
      .populate('targetDepartmentId', 'departmentName')
      .populate('targetDesignationId', 'title')
      .populate('opportunityId', 'title')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, data: applications });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const recommendApplication = async (req: Request, res: Response) => {
  try {
    const managerId = (req as any).user.id;
    const { managerRecommendation, managerRemarks } = req.body;
    
    const application = await InternalApplication.findById(req.params.id).populate('employeeId');
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    const employee = application.employeeId as any;
    
    const projects = await Project.find({ managerId });
    const teamMemberIds = [...new Set(projects.flatMap(p => (p.teamMembers || []).map(id => id ? id.toString() : null).filter(Boolean)))];

    const employeeIdStr = (employee._id || employee).toString();
    if (!teamMemberIds.includes(employeeIdStr)) {
      return res.status(403).json({ success: false, message: 'Not authorized to review this application' });
    }

    application.managerRecommendation = managerRecommendation;
    application.managerRemarks = managerRemarks;
    if (application.status === 'Applied') {
      application.status = 'Under Review';
    }
    await application.save();

    res.status(200).json({ success: true, data: application });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};
