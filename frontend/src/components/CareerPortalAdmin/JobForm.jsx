import React, { useState, useEffect, useRef } from 'react';
import { API_BASE_URL } from '../../config/api';

const ALLOWED_EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Internship', 'Contract'];
const ALLOWED_CREATE_STATUSES = ['Draft', 'Published'];
const ALLOWED_UPDATE_STATUSES = ['Draft', 'Published', 'Closed'];
const MAX_VACANCIES = 100;
const MAX_EXPERIENCE_YEARS = 50;
const MAX_SALARY = 10000000;
const MAX_REQUIRED_SKILLS = 20;

const INITIAL_FORM_DATA = {
  title: '',
  departmentId: '',
  employmentType: 'Full-time',
  experienceRequired: '',
  vacancies: '1',
  location: '',
  salaryRange: '',
  requiredSkills: '',
  description: '',
  responsibilities: '',
  qualifications: '',
  deadline: '',
  status: 'Draft'
};

const EMPTY_FIELD_ERRORS = {
  title: '',
  departmentId: '',
  employmentType: '',
  experienceRequired: '',
  vacancies: '',
  location: '',
  salaryRange: '',
  requiredSkills: '',
  deadline: '',
  status: '',
  description: '',
  responsibilities: '',
  qualifications: ''
};

const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatDateToLocalYMD = (value) => {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const normalizeSingleLineSpaces = (value) => value.trim().replace(/\s+/g, ' ');

const normalizeMultilineText = (value) =>
  value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/\s{2,}/g, ' '))
    .join('\n')
    .trim()
    .replace(/\n{3,}/g, '\n\n');

const hasMeaningfulWords = (text) => {
  const words = text.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const alphaWords = words.filter((w) => /^[A-Za-z]+$/.test(w));
  if (alphaWords.length === 0) {
    return words.some((w) => /[A-Za-z]{2,}/.test(w) && !/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w));
  }
  return alphaWords.some((w) => {
    if (/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w)) return false;
    if (w.length >= 3 && !/[aeiouyAEIOUY]/.test(w)) return false;
    return true;
  });
};

const hasRepeatedMeaninglessLetters = (text) => {
  const words = text.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.some((w) => w.toLowerCase() !== 'www' && /([A-Za-z])\1{2,}/i.test(w));
};

const parseSalaryAmount = (segment) => {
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

const validateJobTextArea = (value, label, minLength, maxLength) => {
  const raw = typeof value === 'string' ? value : '';
  if (raw.trim().length === 0) {
    return raw.length > 0
      ? `${label} cannot be empty or contain only spaces`
      : `${label} is required`;
  }
  const normalized = normalizeMultilineText(raw);
  if (!/[A-Za-z]/.test(normalized)) {
    if (/^-?\d+(\.\d+)?$/.test(normalized)) {
      return `${label} cannot contain numbers only; it must include meaningful text`;
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return `${label} cannot contain special characters alone; it must include meaningful text`;
    }
    return `${label} must contain at least one alphabetic character`;
  }
  if (
    /^-[^\s]/.test(normalized) ||
    !/^[A-Za-z0-9"'(*•[-]/u.test(normalized) ||
    (normalized.startsWith('-') && !/^-\s+[A-Za-z0-9]/.test(normalized))
  ) {
    return `${label} must begin with meaningful text`;
  }
  if (/([A-Za-z])\1{3,}/i.test(normalized)) {
    return `${label} must contain meaningful text without repeated random characters`;
  }
  if (!hasMeaningfulWords(normalized)) {
    return `${label} must contain meaningful text`;
  }
  if (normalized.length < minLength) {
    return `${label} must be at least ${minLength} characters`;
  }
  if (normalized.length > maxLength) {
    return `${label} cannot exceed ${maxLength.toLocaleString('en-US')} characters`;
  }
  return '';
};

const validateJobField = (fieldName, value, context = {}) => {
  const {
    departments = [],
    vacanciesBadInput = false,
    isEditing = false
  } = context;

  if (fieldName === 'title') {
    const raw = typeof value === 'string' ? value : '';
    if (raw.trim().length === 0) {
      return raw.length > 0
        ? 'Job title cannot be empty or contain only spaces'
        : 'Job title is required';
    }
    const normalized = normalizeSingleLineSpaces(raw);
    if (!/^[A-Za-z0-9 ,.:;'"()&/+?#!-]+$/.test(normalized)) {
      return 'Job title can only contain letters, numbers, spaces, and standard punctuation';
    }
    if (!/[A-Za-z]/.test(normalized)) {
      return /^\d+$/.test(normalized)
        ? 'Job title cannot contain numbers only; it must include at least one letter'
        : 'Job title must contain at least one alphabetic character';
    }
    if (!/^[A-Za-z0-9]/.test(normalized) || /[-,:;&/]$/.test(normalized)) {
      return 'Job title must start with a letter or number and cannot end with trailing punctuation';
    }
    if (/([.,:;'"()&/!?-])\1+/.test(normalized) || /-\s*-/.test(normalized)) {
      return 'Job title cannot contain repeated or consecutive punctuation';
    }
    if (hasRepeatedMeaninglessLetters(normalized)) {
      return 'Job title must contain meaningful text without repeated random characters';
    }
    if (!hasMeaningfulWords(normalized)) {
      return 'Job title must contain meaningful text';
    }
    if (normalized.length < 3) {
      return 'Job title must be at least 3 characters';
    }
    if (normalized.length > 100) {
      return 'Job title cannot exceed 100 characters';
    }
    return '';
  }

  if (fieldName === 'departmentId') {
    if (!value) {
      return 'Please select a valid department';
    }
    if (departments.length > 0) {
      const dept = departments.find((d) => d._id === value);
      if (!dept || (dept.status && dept.status !== 'Active')) {
        return 'Please select a valid active department';
      }
    }
    return '';
  }

  if (fieldName === 'employmentType') {
    if (!value || !ALLOWED_EMPLOYMENT_TYPES.includes(value)) {
      return 'Please select a valid employment type';
    }
    return '';
  }

  if (fieldName === 'experienceRequired') {
    const raw = String(value ?? '').trim();
    if (!raw) {
      return 'Experience required is required';
    }
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
      return 'Experience must be a valid non-negative number (e.g., 0, 1.5, or 2)';
    }
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) {
      return 'Experience cannot be negative';
    }
    if (num > MAX_EXPERIENCE_YEARS) {
      return `Experience cannot exceed ${MAX_EXPERIENCE_YEARS} years`;
    }
    return '';
  }

  if (fieldName === 'vacancies') {
    if (vacanciesBadInput) {
      return 'Vacancies must be a positive whole number';
    }
    const raw = String(value ?? '').trim();
    if (!raw) {
      return 'Vacancies is required';
    }
    if (!/^\d+$/.test(raw)) {
      return 'Vacancies must be a positive whole number';
    }
    const num = Number(raw);
    if (num < 1) {
      return 'Vacancies must be at least 1';
    }
    if (num > MAX_VACANCIES) {
      return `Vacancies cannot exceed ${MAX_VACANCIES}`;
    }
    return '';
  }

  if (fieldName === 'location') {
    const raw = typeof value === 'string' ? value : '';
    if (raw.trim().length === 0) {
      return raw.length > 0
        ? 'Location cannot be empty or contain only spaces'
        : 'Location is required';
    }
    const normalized = normalizeSingleLineSpaces(raw);
    if (!/^[A-Za-z0-9 ,-]+$/.test(normalized)) {
      return 'Location can only contain letters, numbers, spaces, commas, and hyphens';
    }
    if (!/[A-Za-z]/.test(normalized)) {
      return /^\d+$/.test(normalized)
        ? 'Location cannot contain numbers only; it must include at least one letter'
        : 'Location must contain at least one alphabetic character';
    }
    if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9]$/.test(normalized)) {
      return 'Location must start and end with a letter or number';
    }
    if (/([,-])\s*\1/.test(normalized)) {
      return 'Location cannot contain consecutive commas or hyphens';
    }
    if (hasRepeatedMeaninglessLetters(normalized)) {
      return 'Location must contain meaningful text without repeated random characters';
    }
    if (!hasMeaningfulWords(normalized)) {
      return 'Location must contain meaningful text';
    }
    if (normalized.length < 2) {
      return 'Location must be at least 2 characters';
    }
    if (normalized.length > 150) {
      return 'Location cannot exceed 150 characters';
    }
    return '';
  }

  if (fieldName === 'salaryRange') {
    const raw = typeof value === 'string' ? value : '';
    if (raw === '') {
      return '';
    }
    if (raw.trim().length === 0) {
      return 'Salary range cannot contain only spaces';
    }
    const normalized = normalizeSingleLineSpaces(raw.replace(/[–—]/g, '-'));
    if (normalized.startsWith('-')) {
      return 'Salary cannot be negative';
    }
    if (/[A-Za-z]/.test(normalized)) {
      return 'Salary range cannot contain letters; enter numeric amounts only';
    }
    const parts = normalized.split('-');
    if (parts.length > 2) {
      const hasNeg = /-\s*-/.test(normalized);
      return hasNeg
        ? 'Salary cannot be negative'
        : 'Enter either a single salary amount or a min - max range';
    }
    const minRes = parseSalaryAmount(parts[0]);
    if (minRes.error) {
      return minRes.error;
    }
    if (parts.length === 2) {
      const maxRes = parseSalaryAmount(parts[1]);
      if (maxRes.error) {
        return maxRes.error;
      }
      if (maxRes.amount < minRes.amount) {
        return 'Maximum salary must be greater than or equal to minimum salary';
      }
    }
    return '';
  }

  if (fieldName === 'requiredSkills') {
    const raw = typeof value === 'string' ? value : '';
    if (!raw.trim()) {
      return raw.length > 0
        ? 'Required skills cannot contain only spaces'
        : 'At least one required skill is required';
    }
    const entries = raw.split(',');
    if (entries.length > MAX_REQUIRED_SKILLS) {
      return `You can specify at most ${MAX_REQUIRED_SKILLS} skills`;
    }
    const seen = new Set();
    for (const entry of entries) {
      const skill = entry.trim().replace(/\s+/g, ' ');
      if (!skill) {
        return 'Skill entries cannot be empty (remove extra commas)';
      }
      if (!/^[A-Za-z0-9 .+#/-]+$/.test(skill)) {
        return `Invalid skill "${skill}". Use letters, numbers, spaces, or standard tech symbols (. + # / -)`;
      }
      if (!/[A-Za-z]/.test(skill)) {
        return `Skill "${skill}" must contain at least one alphabetic character`;
      }
      if (
        /^-[^\s]*/.test(skill) ||
        /-\s*-/.test(skill) ||
        hasRepeatedMeaninglessLetters(skill) ||
        /^([bcdfghjkmnpqrstvwxyz])\1[a-z]/i.test(skill)
      ) {
        return `Skill "${skill}" must be a valid skill name`;
      }
      if (skill.length > 50) {
        return `Skill "${skill}" cannot exceed 50 characters`;
      }
      const key = skill.toLowerCase();
      if (seen.has(key)) {
        return `Duplicate skill "${skill}" is not allowed`;
      }
      seen.add(key);
    }
    return '';
  }

  if (fieldName === 'deadline') {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) {
      return 'Application deadline is required';
    }
    const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!ymdMatch) {
      return 'Please enter a valid application deadline';
    }
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month - 1 ||
      parsed.getDate() !== day
    ) {
      return 'Please enter a valid application deadline';
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (parsed.getTime() < today.getTime()) {
      return 'Application deadline cannot be in the past';
    }
    return '';
  }

  if (fieldName === 'status') {
    const allowed = isEditing ? ALLOWED_UPDATE_STATUSES : ALLOWED_CREATE_STATUSES;
    if (!value || !allowed.includes(value)) {
      return isEditing
        ? 'Status must be Draft, Published, or Closed'
        : 'Status must be Draft or Published';
    }
    return '';
  }

  if (fieldName === 'description') {
    return validateJobTextArea(value, 'Job description', 20, 10000);
  }
  if (fieldName === 'responsibilities') {
    return validateJobTextArea(value, 'Responsibilities', 10, 5000);
  }
  if (fieldName === 'qualifications') {
    return validateJobTextArea(value, 'Qualifications', 10, 5000);
  }

  return '';
};

const validateAllJobFields = (data, context = {}) => ({
  title: validateJobField('title', data.title, context),
  departmentId: validateJobField('departmentId', data.departmentId, context),
  employmentType: validateJobField('employmentType', data.employmentType, context),
  experienceRequired: validateJobField('experienceRequired', data.experienceRequired, context),
  vacancies: validateJobField('vacancies', data.vacancies, context),
  location: validateJobField('location', data.location, context),
  salaryRange: validateJobField('salaryRange', data.salaryRange, context),
  requiredSkills: validateJobField('requiredSkills', data.requiredSkills, context),
  deadline: validateJobField('deadline', data.deadline, context),
  status: validateJobField('status', data.status, context),
  description: validateJobField('description', data.description, context),
  responsibilities: validateJobField('responsibilities', data.responsibilities, context),
  qualifications: validateJobField('qualifications', data.qualifications, context)
});

const JobForm = ({ job, onClose, onSave }) => {
  const [departments, setDepartments] = useState([]);
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);
  const [fieldErrors, setFieldErrors] = useState(EMPTY_FIELD_ERRORS);
  const [formError, setFormError] = useState('');
  const [vacanciesBadInput, setVacanciesBadInput] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);
  const isEditing = Boolean(job);

  useEffect(() => {
    fetchDepartments();
  }, []);

  useEffect(() => {
    setFormError('');
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setVacanciesBadInput(false);

    if (job) {
      setFormData({
        title: job.title || '',
        departmentId: job.departmentId?._id || job.departmentId || '',
        employmentType: job.employmentType || 'Full-time',
        experienceRequired:
          job.experienceRequired !== undefined && job.experienceRequired !== null
            ? String(job.experienceRequired)
            : '',
        vacancies:
          job.vacancies !== undefined && job.vacancies !== null
            ? String(job.vacancies)
            : '1',
        location: job.location || '',
        salaryRange: job.salaryRange || '',
        requiredSkills: Array.isArray(job.requiredSkills)
          ? job.requiredSkills.join(', ')
          : (job.requiredSkills || ''),
        description: job.description || '',
        responsibilities: job.responsibilities || '',
        qualifications: job.qualifications || '',
        deadline: formatDateToLocalYMD(job.deadline),
        status: job.status || 'Draft'
      });
    } else {
      setFormData(INITIAL_FORM_DATA);
    }
  }, [job]);

  const fetchDepartments = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/departments`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (data.success) {
        setDepartments(data.data);
      }
    } catch (err) {
      console.error('Error fetching departments', err);
    }
  };

  const activeDepartments = departments.filter((d) => !d.status || d.status === 'Active');

  const handleChange = (e) => {
    const { name } = e.target;
    let { value } = e.target;
    const isVacBadInput = name === 'vacancies' ? Boolean(e.target.validity?.badInput) : vacanciesBadInput;

    if (name === 'title' || name === 'location' || name === 'salaryRange') {
      value = value.replace(/ {2,}/g, ' ');
    }
    if (name === 'vacancies') {
      setVacanciesBadInput(isVacBadInput);
    }

    setFormData((prev) => ({ ...prev, [name]: value }));
    setFormError('');

    const nextErr = validateJobField(name, value, {
      departments,
      vacanciesBadInput: isVacBadInput,
      isEditing
    });
    setFieldErrors((prev) => ({ ...prev, [name]: nextErr }));
  };

  const handleBlur = (e) => {
    const { name } = e.target;
    let value = formData[name];

    if (
      name === 'title' ||
      name === 'location' ||
      name === 'salaryRange' ||
      name === 'experienceRequired'
    ) {
      value = (typeof value === 'string' ? value : '').trim().replace(/\s+/g, ' ');
      setFormData((prev) => ({ ...prev, [name]: value }));
    } else if (name === 'requiredSkills') {
      value = (typeof value === 'string' ? value : '')
        .split(',')
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .join(', ');
      setFormData((prev) => ({ ...prev, requiredSkills: value }));
    } else if (
      name === 'description' ||
      name === 'responsibilities' ||
      name === 'qualifications'
    ) {
      value = normalizeMultilineText(typeof value === 'string' ? value : '');
      setFormData((prev) => ({ ...prev, [name]: value }));
    }

    const nextErr = validateJobField(name, value, {
      departments,
      vacanciesBadInput,
      isEditing
    });
    setFieldErrors((prev) => ({ ...prev, [name]: nextErr }));
  };

  const isFormValid = Object.values(
    validateAllJobFields(formData, {
      departments,
      vacanciesBadInput,
      isEditing
    })
  ).every((err) => !err);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSubmitting) return;

    const normalizedFormData = {
      title: normalizeSingleLineSpaces(formData.title),
      departmentId: formData.departmentId,
      employmentType: formData.employmentType,
      experienceRequired: String(formData.experienceRequired ?? '').trim(),
      vacancies: String(formData.vacancies ?? '').trim(),
      location: normalizeSingleLineSpaces(formData.location),
      salaryRange: normalizeSingleLineSpaces(formData.salaryRange.replace(/[–—]/g, '-')),
      requiredSkills: (typeof formData.requiredSkills === 'string' ? formData.requiredSkills : '')
        .split(',')
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .join(', '),
      description: normalizeMultilineText(formData.description),
      responsibilities: normalizeMultilineText(formData.responsibilities),
      qualifications: normalizeMultilineText(formData.qualifications),
      deadline: formData.deadline.trim(),
      status: formData.status
    };

    const nextErrors = validateAllJobFields(normalizedFormData, {
      departments,
      vacanciesBadInput,
      isEditing
    });
    setFieldErrors(nextErrors);

    if (Object.values(nextErrors).some(Boolean)) {
      setFormError('Please fix the highlighted validation errors before saving.');
      return;
    }

    const payload = {
      ...normalizedFormData,
      vacancies: Number(normalizedFormData.vacancies),
      requiredSkills: normalizedFormData.requiredSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    };

    const url = job ? `${API_BASE_URL}/api/jobs/${job._id}` : `${API_BASE_URL}/api/jobs`;
    const method = job ? 'PUT' : 'POST';

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setFormError('');

    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (data.success) {
        onSave(
          data.message ||
            (job ? 'Job updated successfully' : 'Job created successfully')
        );
      } else {
        if (data.errors && typeof data.errors === 'object') {
          setFieldErrors((prev) => ({ ...prev, ...data.errors }));
        }
        setFormError(data.error || data.message || 'Failed to save job');
      }
    } catch {
      setFormError('Network error while saving job');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="hrcp-modal-overlay">
      <div className="hrcp-modal">
        <div className="hrcp-modal-header">
          <h2>{job ? 'Edit Job' : 'Create Job'}</h2>
          <button
            type="button"
            className="hrcp-modal-close"
            onClick={() => !isSubmitting && onClose()}
            disabled={isSubmitting}
          >
            &times;
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit}>
          <div className="hrcp-modal-body">
            {formError && (
              <div className="hrcp-form-error" role="alert">
                {formError}
              </div>
            )}
            <div className="hrcp-form-grid">

              <div className="hrcp-form-group full-width">
                <label>Job Title *</label>
                <input
                  type="text"
                  name="title"
                  value={formData.title}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  maxLength={100}
                  className={fieldErrors.title ? 'hrcp-input-error' : ''}
                  required
                />
                {fieldErrors.title && (
                  <span className="hrcp-field-error">{fieldErrors.title}</span>
                )}
              </div>

              <div className="hrcp-form-group">
                <label>Department *</label>
                <select
                  name="departmentId"
                  value={formData.departmentId}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={fieldErrors.departmentId ? 'hrcp-input-error' : ''}
                  required
                >
                  <option value="">Select Department</option>
                  {activeDepartments.map(dept => (
                    <option key={dept._id} value={dept._id}>{dept.departmentName}</option>
                  ))}
                </select>
                {fieldErrors.departmentId && (
                  <span className="hrcp-field-error">{fieldErrors.departmentId}</span>
                )}
              </div>

              <div className="hrcp-form-group">
                <label>Employment Type *</label>
                <select
                  name="employmentType"
                  value={formData.employmentType}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={fieldErrors.employmentType ? 'hrcp-input-error' : ''}
                  required
                >
                  <option value="Full-time">Full-time</option>
                  <option value="Part-time">Part-time</option>
                  <option value="Internship">Internship</option>
                  <option value="Contract">Contract</option>
                </select>
                {fieldErrors.employmentType && (
                  <span className="hrcp-field-error">{fieldErrors.employmentType}</span>
                )}
              </div>

              <div className="hrcp-form-group">
                <label>Experience Required (Years) *</label>
                <input
                  type="text"
                  name="experienceRequired"
                  value={formData.experienceRequired}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder="e.g. 0, 1.5, 3"
                  className={fieldErrors.experienceRequired ? 'hrcp-input-error' : ''}
                  required
                />
                {fieldErrors.experienceRequired && (
                  <span className="hrcp-field-error">{fieldErrors.experienceRequired}</span>
                )}
              </div>

              <div className="hrcp-form-group">
                <label>Vacancies *</label>
                <input
                  type="number"
                  name="vacancies"
                  value={formData.vacancies}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  min="1"
                  max={MAX_VACANCIES}
                  step="1"
                  className={fieldErrors.vacancies ? 'hrcp-input-error' : ''}
                  required
                />
                {fieldErrors.vacancies && (
                  <span className="hrcp-field-error">{fieldErrors.vacancies}</span>
                )}
              </div>

              <div className="hrcp-form-group">
                <label>Location *</label>
                <input
                  type="text"
                  name="location"
                  value={formData.location}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  maxLength={150}
                  className={fieldErrors.location ? 'hrcp-input-error' : ''}
                  required
                />
                {fieldErrors.location && (
                  <span className="hrcp-field-error">{fieldErrors.location}</span>
                )}
              </div>

              <div className="hrcp-form-group">
                <label>Salary Range (Optional)</label>
                <input
                  type="text"
                  name="salaryRange"
                  value={formData.salaryRange}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder="e.g. 50000 - 80000"
                  className={fieldErrors.salaryRange ? 'hrcp-input-error' : ''}
                />
                {fieldErrors.salaryRange && (
                  <span className="hrcp-field-error">{fieldErrors.salaryRange}</span>
                )}
              </div>

              <div className="hrcp-form-group">
                <label>Application Deadline *</label>
                <input
                  type="date"
                  name="deadline"
                  min={getTodayDateString()}
                  value={formData.deadline}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={fieldErrors.deadline ? 'hrcp-input-error' : ''}
                  required
                />
                {fieldErrors.deadline && (
                  <span className="hrcp-field-error">{fieldErrors.deadline}</span>
                )}
              </div>

              <div className="hrcp-form-group">
                <label>Status *</label>
                <select
                  name="status"
                  value={formData.status}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={fieldErrors.status ? 'hrcp-input-error' : ''}
                  required
                >
                  <option value="Draft">Draft</option>
                  <option value="Published">Published</option>
                  {isEditing && job?.status === 'Closed' && (
                    <option value="Closed">Closed</option>
                  )}
                </select>
                {fieldErrors.status && (
                  <span className="hrcp-field-error">{fieldErrors.status}</span>
                )}
              </div>

              <div className="hrcp-form-group full-width">
                <label>Required Skills (Comma separated) *</label>
                <input
                  type="text"
                  name="requiredSkills"
                  value={formData.requiredSkills}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder="Java, Python, React.js, Node.js, SQL"
                  className={fieldErrors.requiredSkills ? 'hrcp-input-error' : ''}
                  required
                />
                {fieldErrors.requiredSkills && (
                  <span className="hrcp-field-error">{fieldErrors.requiredSkills}</span>
                )}
              </div>

              <div className="hrcp-form-group full-width">
                <label>Job Description *</label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  rows="4"
                  maxLength={10000}
                  className={fieldErrors.description ? 'hrcp-input-error' : ''}
                  required
                ></textarea>
                {fieldErrors.description && (
                  <span className="hrcp-field-error">{fieldErrors.description}</span>
                )}
              </div>

              <div className="hrcp-form-group full-width">
                <label>Responsibilities *</label>
                <textarea
                  name="responsibilities"
                  value={formData.responsibilities}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  rows="3"
                  maxLength={5000}
                  className={fieldErrors.responsibilities ? 'hrcp-input-error' : ''}
                  required
                ></textarea>
                {fieldErrors.responsibilities && (
                  <span className="hrcp-field-error">{fieldErrors.responsibilities}</span>
                )}
              </div>

              <div className="hrcp-form-group full-width">
                <label>Qualifications *</label>
                <textarea
                  name="qualifications"
                  value={formData.qualifications}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  rows="3"
                  maxLength={5000}
                  className={fieldErrors.qualifications ? 'hrcp-input-error' : ''}
                  required
                ></textarea>
                {fieldErrors.qualifications && (
                  <span className="hrcp-field-error">{fieldErrors.qualifications}</span>
                )}
              </div>

            </div>
          </div>
          <div className="hrcp-modal-footer">
            <button
              type="button"
              className="hrcp-btn-secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="hrcp-btn-primary"
              disabled={isSubmitting || !isFormValid}
            >
              {isSubmitting ? 'Saving...' : 'Save Job'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default JobForm;
