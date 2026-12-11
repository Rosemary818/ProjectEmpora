import { Request, Response } from 'express';
import { Job } from '../models/job.model';
import { JobApplication } from '../models/jobApplication.model';
import { Department } from '../models/department.model';
import { User, IUser } from '../models/user.model';
import { ConversionService } from '../services/conversion.service';
import mongoose from 'mongoose';

const ALLOWED_EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Internship', 'Contract'];
const ALLOWED_CREATE_STATUSES = ['Draft', 'Published'];
const ALLOWED_UPDATE_STATUSES = ['Draft', 'Published', 'Closed'];
const MAX_VACANCIES = 100;
const MAX_EXPERIENCE_YEARS = 50;
const MAX_SALARY = 10000000;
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

const validateExperienceInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || value === '') {
    return { error: 'Experience required is required', normalized: '' };
  }
  const str =
    typeof value === 'number'
      ? String(value)
      : typeof value === 'string'
      ? value.trim()
      : '';
  if (!str) {
    return { error: 'Experience required is required', normalized: '' };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    return {
      error: 'Experience must be a valid non-negative number (e.g., 0, 1.5, or 2)',
      normalized: str,
    };
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) {
    return { error: 'Experience cannot be negative', normalized: str };
  }
  if (num > MAX_EXPERIENCE_YEARS) {
    return {
      error: `Experience cannot exceed ${MAX_EXPERIENCE_YEARS} years`,
      normalized: str,
    };
  }
  return { normalized: String(num) };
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

const validateLocationInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Location is required', normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Location cannot be empty or contain only spaces'
          : 'Location is required',
      normalized: '',
    };
  }

  const normalized = normalizeSingleLineSpaces(value);

  if (!/^[A-Za-z0-9 ,-]+$/.test(normalized)) {
    return {
      error: 'Location can only contain letters, numbers, spaces, commas, and hyphens',
      normalized,
    };
  }
  if (!/[A-Za-z]/.test(normalized)) {
    return {
      error: /^\d+$/.test(normalized)
        ? 'Location cannot contain numbers only; it must include at least one letter'
        : 'Location must contain at least one alphabetic character',
      normalized,
    };
  }
  if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9]$/.test(normalized)) {
    return {
      error: 'Location must start and end with a letter or number',
      normalized,
    };
  }
  if (/([,-])\s*\1/.test(normalized)) {
    return {
      error: 'Location cannot contain consecutive commas or hyphens',
      normalized,
    };
  }
  if (hasRepeatedMeaninglessLetters(normalized)) {
    return {
      error: 'Location must contain meaningful text without repeated random characters',
      normalized,
    };
  }
  if (!hasMeaningfulWords(normalized)) {
    return {
      error: 'Location must contain meaningful text',
      normalized,
    };
  }
  if (normalized.length < 2) {
    return { error: 'Location must be at least 2 characters', normalized };
  }
  if (normalized.length > 150) {
    return { error: 'Location cannot exceed 150 characters', normalized };
  }

  return { normalized };
};

const parseSalaryAmount = (segment: string): { error?: string; amount?: number } => {
  const trimmed = segment.trim();
  if (!trimmed) {
    return { error: 'Salary range bounds cannot be empty' };
  }
  if (/^[$₹]?\s*-/.test(trimmed)) {
    return { error: 'Salary cannot be negative' };
  }
  if (/[A-Za-z]/.test(trimmed)) {
    return { error: 'Salary range cannot contain letters; enter numeric amounts only' };
  }
  const match = /^([$₹])?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    return { error: 'Salary must contain valid non-negative numbers (e.g., 50000 or 50000 - 80000)' };
  }
  const numericStr = `${match[2].replace(/,/g, '')}${match[3] ? `.${match[3]}` : ''}`;
  const amount = Number(numericStr);
  if (!Number.isFinite(amount) || amount < 0) {
    return { error: 'Salary cannot be negative' };
  }
  if (amount > MAX_SALARY) {
    return { error: `Salary cannot exceed ${MAX_SALARY.toLocaleString('en-US')}` };
  }
  return { amount };
};

const validateSalaryRangeInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: '' };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      return { error: 'Salary cannot be negative', normalized: String(value) };
    }
    if (value > MAX_SALARY) {
      return {
        error: `Salary cannot exceed ${MAX_SALARY.toLocaleString('en-US')}`,
        normalized: String(value),
      };
    }
    return { normalized: String(value) };
  }
  if (typeof value !== 'string') {
    return { error: 'Salary range must be a valid text or numeric value', normalized: '' };
  }
  if (value.trim().length === 0) {
    return { error: 'Salary range cannot contain only spaces', normalized: '' };
  }

  const normalized = normalizeSingleLineSpaces(value.replace(/[–—]/g, '-'));

  if (normalized.startsWith('-')) {
    return { error: 'Salary cannot be negative', normalized };
  }
  if (/[A-Za-z]/.test(normalized)) {
    return {
      error: 'Salary range cannot contain letters; enter numeric amounts only',
      normalized,
    };
  }

  const parts = normalized.split('-');
  if (parts.length > 2) {
    const hasNeg = /-\s*-/.test(normalized);
    return {
      error: hasNeg
        ? 'Salary cannot be negative'
        : 'Enter either a single salary amount or a min - max range',
      normalized,
    };
  }

  const minRes = parseSalaryAmount(parts[0]);
  if (minRes.error) {
    return { error: minRes.error, normalized };
  }

  if (parts.length === 2) {
    const maxRes = parseSalaryAmount(parts[1]);
    if (maxRes.error) {
      return { error: maxRes.error, normalized };
    }
    if ((maxRes.amount as number) < (minRes.amount as number)) {
      return {
        error: 'Maximum salary must be greater than or equal to minimum salary',
        normalized,
      };
    }
  }

  return { normalized };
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

const validateJobTextAreaInput = (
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

// Create a new job
export const createJob = async (req: Request, res: Response) => {
  try {
    const {
      title,
      departmentId,
      employmentType,
      experienceRequired,
      vacancies,
      location,
      salaryRange,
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

    if (!departmentId || typeof departmentId !== 'string' || !mongoose.Types.ObjectId.isValid(departmentId)) {
      errors.departmentId = 'Please select a valid department';
    } else {
      const dept = await Department.findById(departmentId);
      if (!dept) {
        errors.departmentId = 'Selected department does not exist';
      } else if (dept.status !== 'Active') {
        errors.departmentId = 'Selected department is not active';
      }
    }

    if (
      !employmentType ||
      typeof employmentType !== 'string' ||
      !ALLOWED_EMPLOYMENT_TYPES.includes(employmentType)
    ) {
      errors.employmentType = 'Please select a valid employment type';
    }

    const expResult = validateExperienceInput(experienceRequired);
    if (expResult.error) errors.experienceRequired = expResult.error;

    const vacanciesResult = validateVacanciesInput(vacancies);
    if (vacanciesResult.error) errors.vacancies = vacanciesResult.error;

    const locationResult = validateLocationInput(location);
    if (locationResult.error) errors.location = locationResult.error;

    const salaryResult = validateSalaryRangeInput(salaryRange);
    if (salaryResult.error) errors.salaryRange = salaryResult.error;

    const skillsResult = validateRequiredSkillsInput(requiredSkills);
    if (skillsResult.error) errors.requiredSkills = skillsResult.error;

    const deadlineResult = validateDeadlineInput(deadline);
    if (deadlineResult.error) errors.deadline = deadlineResult.error;

    const resolvedStatus =
      status === undefined || status === null || status === '' ? 'Draft' : status;
    if (
      typeof resolvedStatus !== 'string' ||
      !ALLOWED_CREATE_STATUSES.includes(resolvedStatus)
    ) {
      errors.status = 'Status must be Draft or Published';
    }

    const descResult = validateJobTextAreaInput(description, 'Job description', 20, 10000);
    if (descResult.error) errors.description = descResult.error;

    const respResult = validateJobTextAreaInput(responsibilities, 'Responsibilities', 10, 5000);
    if (respResult.error) errors.responsibilities = respResult.error;

    const qualResult = validateJobTextAreaInput(qualifications, 'Qualifications', 10, 5000);
    if (qualResult.error) errors.qualifications = qualResult.error;

    if (Object.keys(errors).length > 0) {
      const firstError = Object.values(errors)[0];
      return res.status(400).json({
        success: false,
        error: firstError,
        message: firstError,
        errors,
      });
    }

    const job = new Job({
      title: titleResult.normalized,
      departmentId,
      employmentType,
      experienceRequired: expResult.normalized,
      vacancies: vacanciesResult.normalized,
      location: locationResult.normalized,
      salaryRange: salaryResult.normalized,
      requiredSkills: skillsResult.normalized,
      description: descResult.normalized,
      responsibilities: respResult.normalized,
      qualifications: qualResult.normalized,
      deadline: deadlineResult.normalized,
      status: resolvedStatus,
    });
    await job.save();
    res.status(201).json({
      success: true,
      data: job,
      message: 'Job created successfully',
    });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// Get all jobs (for HR Admin)
export const getJobs = async (req: Request, res: Response) => {
  try {
    const jobs = await Job.find()
      .populate('departmentId', 'departmentName')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: jobs });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Get only published jobs (for Career Portal)
export const getPublishedJobs = async (req: Request, res: Response) => {
  try {
    const jobs = await Job.find({ 
      status: 'Published',
      deadline: { $gte: new Date() }
    })
      .populate('departmentId', 'departmentName')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: jobs });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Get job by ID
export const getJobById = async (req: Request, res: Response) => {
  try {
    const job = await Job.findById(req.params.id)
      .populate('departmentId', 'departmentName');
    if (!job) {
      return res.status(404).json({ success: false, error: 'Job not found' });
    }
    res.status(200).json({ success: true, data: job });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Update a job
export const updateJob = async (req: Request, res: Response) => {
  try {
    const existingJob = await Job.findById(req.params.id);
    if (!existingJob) {
      return res.status(404).json({ success: false, error: 'Job not found' });
    }

    const {
      title,
      departmentId,
      employmentType,
      experienceRequired,
      vacancies,
      location,
      salaryRange,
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

    if (departmentId !== undefined) {
      if (!departmentId || typeof departmentId !== 'string' || !mongoose.Types.ObjectId.isValid(departmentId)) {
        errors.departmentId = 'Please select a valid department';
      } else {
        const dept = await Department.findById(departmentId);
        if (!dept) {
          errors.departmentId = 'Selected department does not exist';
        } else if (dept.status !== 'Active') {
          errors.departmentId = 'Selected department is not active';
        } else {
          updates.departmentId = departmentId;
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

    if (experienceRequired !== undefined) {
      const expResult = validateExperienceInput(experienceRequired);
      if (expResult.error) errors.experienceRequired = expResult.error;
      else updates.experienceRequired = expResult.normalized;
    }

    if (vacancies !== undefined) {
      const vacanciesResult = validateVacanciesInput(vacancies);
      if (vacanciesResult.error) errors.vacancies = vacanciesResult.error;
      else updates.vacancies = vacanciesResult.normalized;
    }

    if (location !== undefined) {
      const locationResult = validateLocationInput(location);
      if (locationResult.error) errors.location = locationResult.error;
      else updates.location = locationResult.normalized;
    }

    if (salaryRange !== undefined) {
      const salaryResult = validateSalaryRangeInput(salaryRange);
      if (salaryResult.error) errors.salaryRange = salaryResult.error;
      else updates.salaryRange = salaryResult.normalized;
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
      if (typeof status !== 'string' || !ALLOWED_UPDATE_STATUSES.includes(status)) {
        errors.status = 'Status must be Draft, Published, or Closed';
      } else {
        updates.status = status;
      }
    }

    if (description !== undefined) {
      const descResult = validateJobTextAreaInput(description, 'Job description', 20, 10000);
      if (descResult.error) errors.description = descResult.error;
      else updates.description = descResult.normalized;
    }

    if (responsibilities !== undefined) {
      const respResult = validateJobTextAreaInput(responsibilities, 'Responsibilities', 10, 5000);
      if (respResult.error) errors.responsibilities = respResult.error;
      else updates.responsibilities = respResult.normalized;
    }

    if (qualifications !== undefined) {
      const qualResult = validateJobTextAreaInput(qualifications, 'Qualifications', 10, 5000);
      if (qualResult.error) errors.qualifications = qualResult.error;
      else updates.qualifications = qualResult.normalized;
    }

    if (Object.keys(errors).length > 0) {
      const firstError = Object.values(errors)[0];
      return res.status(400).json({
        success: false,
        error: firstError,
        message: firstError,
        errors,
      });
    }

    const job = await Job.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    })
      .populate('departmentId', 'departmentName');

    res.status(200).json({
      success: true,
      data: job,
      message: 'Job updated successfully',
    });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// Delete a job
export const deleteJob = async (req: Request, res: Response) => {
  try {
    const job = await Job.findByIdAndDelete(req.params.id);
    if (!job) {
      return res.status(404).json({ success: false, error: 'Job not found' });
    }
    res.status(200).json({ success: true, data: {} });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Get job statistics
export const getJobStats = async (req: Request, res: Response) => {
  try {
    const totalJobs = await Job.countDocuments();
    const publishedJobs = await Job.countDocuments({ status: 'Published' });
    const draftJobs = await Job.countDocuments({ status: 'Draft' });
    const closedJobs = await Job.countDocuments({ status: 'Closed' });

    res.status(200).json({
      success: true,
      data: {
        total: totalJobs,
        published: publishedJobs,
        draft: draftJobs,
        closed: closedJobs,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Get all applications for HR Admin
export const getAllApplications = async (req: Request, res: Response) => {
  try {
    const { JobApplication } = await import('../models/jobApplication.model');
    
    const applications = await JobApplication.find()
      .populate('candidateId', 'firstName lastName email phoneNumber location profileImage')
      .populate({
        path: 'jobId',
        select: 'title departmentId employmentType location',
        populate: { path: 'departmentId', select: 'departmentName' }
      })
      .sort({ appliedAt: -1 });
      
    res.status(200).json({ success: true, data: applications });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// Update an application status
export const updateApplicationStatus = async (req: Request, res: Response) => {
  try {
    const { JobApplication } = await import('../models/jobApplication.model');
    const { status, offerLetterUrl } = req.body;
    
    if (!status) {
      return res.status(400).json({ success: false, error: 'Status is required' });
    }

    const application = await JobApplication.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ success: false, error: 'Application not found' });
    }

    application.status = status;
    if (offerLetterUrl) {
      application.offerLetterUrl = offerLetterUrl;
    }
    application.statusHistory.push({ status, date: new Date() });
    
    await application.save();

    // If converted to employee, update user role
    let emailSent = false;
    if (status === 'Converted to Employee') {
      const user = await User.findById(application.candidateId);
      if (user) {
        if (user.role === 'Employee') {
          return res.status(400).json({ success: false, error: 'This candidate has already been converted to an employee' });
        }
        
        const result = await ConversionService.setupEmployeeCredentialsAndEmail(user as IUser);
        emailSent = result.emailSent;
        // Saving the user will trigger the pre-save hook to generate employeeCode if not set
        await user.save();
      }
    }

    res.status(200).json({ success: true, data: application, emailSent });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const resendWelcomeEmail = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const application = await JobApplication.findById(id);
    
    if (!application) {
      return res.status(404).json({ success: false, error: 'Application not found' });
    }

    if (application.status !== 'Converted to Employee') {
      return res.status(400).json({ success: false, error: 'Application has not been converted to an employee yet' });
    }

    const user = await User.findById(application.candidateId);
    if (!user) {
      return res.status(404).json({ success: false, error: 'Employee account not found for this application' });
    }

    const emailSent = await ConversionService.regeneratePasswordAndResendEmail(user as IUser);
    await user.save();

    if (!emailSent) {
      return res.status(500).json({ success: false, error: 'Failed to send welcome email' });
    }

    res.status(200).json({
      success: true,
      message: 'Welcome email resent successfully',
      email: user.email
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};
