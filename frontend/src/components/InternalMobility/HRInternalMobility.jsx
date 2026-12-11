import React, { useState, useEffect, useRef } from 'react';
import './HRInternalMobility.css';
import ScheduleInternalInterviewModal from './ScheduleInternalInterviewModal';
import { API_BASE_URL } from '../../config/api';

const ALLOWED_EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship'];
const ALLOWED_OPPORTUNITY_STATUSES = ['Draft', 'Published', 'Closed'];
const MAX_VACANCIES = 100;
const MAX_EXPERIENCE_YEARS = 50;
const MAX_REQUIRED_SKILLS = 20;

const INITIAL_FORM_DATA = {
  title: '',
  departmentId: '',
  designationId: '',
  employmentType: 'Full-time',
  vacancies: '1',
  experienceRequired: '',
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
  designationId: '',
  employmentType: '',
  vacancies: '',
  experienceRequired: '',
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

const validateOpportunityTextArea = (value, label, minLength, maxLength) => {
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

const validateOpportunityField = (fieldName, value, context = {}) => {
  const {
    departments = [],
    designations = [],
    departmentId = '',
    vacanciesBadInput = false
  } = context;

  if (fieldName === 'title') {
    const raw = typeof value === 'string' ? value : '';
    if (raw.trim().length === 0) {
      return raw.length > 0
        ? 'Job title cannot be empty or contain only spaces'
        : 'Job title is required';
    }
    const normalized = raw.trim().replace(/\s+/g, ' ');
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

  if (fieldName === 'designationId') {
    if (!departmentId) {
      return 'Please select a department first';
    }
    if (!value) {
      return 'Please select a valid designation';
    }
    if (designations.length > 0) {
      const desig = designations.find(
        (d) =>
          d._id === value &&
          (!d.status || d.status === 'Active') &&
          (d.departmentId === departmentId || d.departmentId?._id === departmentId)
      );
      if (!desig) {
        return 'Selected designation does not belong to the chosen department';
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

  if (fieldName === 'experienceRequired') {
    const raw = String(value ?? '').trim();
    if (!raw) {
      return 'Experience required is required';
    }
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
      return 'Experience must be a valid non-negative number (e.g., 0, 1.5, or 3)';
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
    if (!value || !ALLOWED_OPPORTUNITY_STATUSES.includes(value)) {
      return 'Status must be Draft, Published, or Closed';
    }
    return '';
  }

  if (fieldName === 'description') {
    return validateOpportunityTextArea(value, 'Job description', 20, 10000);
  }
  if (fieldName === 'responsibilities') {
    return validateOpportunityTextArea(value, 'Responsibilities', 10, 5000);
  }
  if (fieldName === 'qualifications') {
    return validateOpportunityTextArea(value, 'Qualifications', 10, 5000);
  }

  return '';
};

const validateAllOpportunityFields = (data, context = {}) => {
  const fullContext = { ...context, departmentId: data.departmentId };
  return {
    title: validateOpportunityField('title', data.title, fullContext),
    departmentId: validateOpportunityField('departmentId', data.departmentId, fullContext),
    designationId: validateOpportunityField('designationId', data.designationId, fullContext),
    employmentType: validateOpportunityField('employmentType', data.employmentType, fullContext),
    vacancies: validateOpportunityField('vacancies', data.vacancies, fullContext),
    experienceRequired: validateOpportunityField('experienceRequired', data.experienceRequired, fullContext),
    requiredSkills: validateOpportunityField('requiredSkills', data.requiredSkills, fullContext),
    deadline: validateOpportunityField('deadline', data.deadline, fullContext),
    status: validateOpportunityField('status', data.status, fullContext),
    description: validateOpportunityField('description', data.description, fullContext),
    responsibilities: validateOpportunityField('responsibilities', data.responsibilities, fullContext),
    qualifications: validateOpportunityField('qualifications', data.qualifications, fullContext)
  };
};

const HRInternalMobility = ({ user }) => {
  const [activeTab, setActiveTab] = useState('applications'); // 'opportunities', 'applications'
  const [opportunities, setOpportunities] = useState([]);
  const [applications, setApplications] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [successMessage, setSuccessMessage] = useState('');
  const [formError, setFormError] = useState('');

  // Filters state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDepartment, setFilterDepartment] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterRecommendation, setFilterRecommendation] = useState('');

  // Modal states
  const [showFormModal, setShowFormModal] = useState(false);
  const [showAppDetailsModal, setShowAppDetailsModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  
  const [selectedApp, setSelectedApp] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);
  const [fieldErrors, setFieldErrors] = useState(EMPTY_FIELD_ERRORS);
  const [vacanciesBadInput, setVacanciesBadInput] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const isSubmittingRef = useRef(false);
  const successTimerRef = useRef(null);

  // Interview Modal state
  const [interviewModalApp, setInterviewModalApp] = useState(null);

  useEffect(() => {
    fetchInitialData();
    return () => {
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
      }
    };
  }, []);

  const showSuccess = (message) => {
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
    }
    setSuccessMessage(message);
    successTimerRef.current = setTimeout(() => {
      setSuccessMessage('');
    }, 5000);
  };

  const fetchInitialData = async () => {
    setLoading(true);
    try {
      const [oppRes, appRes, deptRes, desigRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/internal-mobility/hr/opportunities`, { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } }),
        fetch(`${API_BASE_URL}/api/internal-mobility/hr/applications`, { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } }),
        fetch(`${API_BASE_URL}/api/departments`, { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } }),
        fetch(`${API_BASE_URL}/api/designations`, { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })
      ]);
      const oppData = await oppRes.json();
      const appData = await appRes.json();
      const deptData = await deptRes.json();
      const desigData = await desigRes.json();

      if (oppData.success) setOpportunities(oppData.data);
      if (appData.success) setApplications(appData.data);
      if (deptData.success) setDepartments(deptData.data);
      if (desigData.success) setDesignations(desigData.data);
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  };

  const activeDepartments = departments.filter((d) => !d.status || d.status === 'Active');

  const getFilteredDesignations = (deptId) =>
    designations.filter(
      (d) =>
        (!d.status || d.status === 'Active') &&
        (d.departmentId === deptId || d.departmentId?._id === deptId)
    );

  const handleOpenForm = (opp = null) => {
    setFormError('');
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setVacanciesBadInput(false);

    if (opp) {
      setFormData({
        title: opp.title || '',
        departmentId: opp.departmentId?._id || opp.departmentId || '',
        designationId: opp.designationId?._id || opp.designationId || '',
        employmentType: opp.employmentType || 'Full-time',
        vacancies: opp.vacancies !== undefined && opp.vacancies !== null ? String(opp.vacancies) : '1',
        experienceRequired: opp.experienceRequired !== undefined && opp.experienceRequired !== null ? String(opp.experienceRequired) : '',
        requiredSkills: Array.isArray(opp.requiredSkills) ? opp.requiredSkills.join(', ') : (opp.requiredSkills || ''),
        description: opp.description || '',
        responsibilities: opp.responsibilities || '',
        qualifications: opp.qualifications || '',
        deadline: formatDateToLocalYMD(opp.deadline),
        status: opp.status || 'Draft'
      });
      setEditingId(opp._id);
    } else {
      setFormData(INITIAL_FORM_DATA);
      setEditingId(null);
    }
    setShowFormModal(true);
  };

  const handleCloseFormModal = () => {
    if (isSubmitting) return;
    setShowFormModal(false);
    setFormError('');
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setVacanciesBadInput(false);
  };

  const handleFormFieldChange = (name, rawValue, badInput = false) => {
    let nextValue = rawValue;
    if (name === 'title') {
      nextValue = rawValue.replace(/ {2,}/g, ' ');
    }

    const nextVacanciesBadInput = name === 'vacancies' ? badInput : vacanciesBadInput;
    if (name === 'vacancies') {
      setVacanciesBadInput(badInput);
    }

    const nextData =
      name === 'departmentId'
        ? { ...formData, departmentId: nextValue, designationId: '' }
        : { ...formData, [name]: nextValue };

    setFormData(nextData);
    setFormError('');

    const ctx = {
      departments,
      designations,
      departmentId: nextData.departmentId,
      vacanciesBadInput: nextVacanciesBadInput
    };
    const nextErr = validateOpportunityField(name, nextValue, ctx);

    setFieldErrors((prev) => {
      const updated = { ...prev, [name]: nextErr };
      if (name === 'departmentId') {
        updated.designationId = '';
      }
      return updated;
    });
  };

  const handleFormFieldBlur = (name) => {
    let nextValue = formData[name];

    if (name === 'title' || name === 'experienceRequired') {
      nextValue = (typeof nextValue === 'string' ? nextValue : '').trim().replace(/\s+/g, ' ');
      setFormData((prev) => ({ ...prev, [name]: nextValue }));
    } else if (name === 'requiredSkills') {
      nextValue = (typeof nextValue === 'string' ? nextValue : '')
        .split(',')
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .join(', ');
      setFormData((prev) => ({ ...prev, requiredSkills: nextValue }));
    } else if (name === 'description' || name === 'responsibilities' || name === 'qualifications') {
      nextValue = normalizeMultilineText(typeof nextValue === 'string' ? nextValue : '');
      setFormData((prev) => ({ ...prev, [name]: nextValue }));
    }

    const nextErr = validateOpportunityField(name, nextValue, {
      departments,
      designations,
      departmentId: formData.departmentId,
      vacanciesBadInput
    });
    setFieldErrors((prev) => ({ ...prev, [name]: nextErr }));
  };

  const isFormValid = Object.values(
    validateAllOpportunityFields(formData, {
      departments,
      designations,
      vacanciesBadInput
    })
  ).every((err) => !err);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSubmitting) return;

    const normalizedFormData = {
      ...formData,
      title: formData.title.trim().replace(/\s+/g, ' '),
      experienceRequired: String(formData.experienceRequired ?? '').trim(),
      requiredSkills: (typeof formData.requiredSkills === 'string' ? formData.requiredSkills : '')
        .split(',')
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .join(', '),
      description: normalizeMultilineText(formData.description),
      responsibilities: normalizeMultilineText(formData.responsibilities),
      qualifications: normalizeMultilineText(formData.qualifications),
      deadline: formData.deadline.trim()
    };

    const nextErrors = validateAllOpportunityFields(normalizedFormData, {
      departments,
      designations,
      vacanciesBadInput
    });
    setFieldErrors(nextErrors);

    if (Object.values(nextErrors).some(Boolean)) {
      setFormError('Please fix the highlighted validation errors before saving.');
      return;
    }

    const dataToSend = {
      ...normalizedFormData,
      vacancies: Number(normalizedFormData.vacancies),
      requiredSkills: normalizedFormData.requiredSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    };
    const url = editingId
      ? `${API_BASE_URL}/api/internal-mobility/hr/opportunities/${editingId}`
      : `${API_BASE_URL}/api/internal-mobility/hr/opportunities`;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setFormError('');

    try {
      const res = await fetch(url, {
        method: editingId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(dataToSend)
      });
      const data = await res.json();
      if (data.success) {
        setShowFormModal(false);
        setFormData(INITIAL_FORM_DATA);
        setFieldErrors(EMPTY_FIELD_ERRORS);
        setVacanciesBadInput(false);
        showSuccess(
          data.message ||
            (editingId
              ? 'Internal opportunity updated successfully'
              : 'Internal opportunity created successfully')
        );
        fetchInitialData();
      } else {
        if (data.errors && typeof data.errors === 'object') {
          setFieldErrors((prev) => ({ ...prev, ...data.errors }));
        }
        setFormError(data.message || 'Failed to save internal opportunity');
      }
    } catch {
      setFormError('Failed to save internal opportunity. Please try again.');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this internal opportunity?')) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/internal-mobility/hr/opportunities/${id}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (data.success) fetchInitialData();
      else alert(data.message);
    } catch (error) {
      console.error('Error deleting:', error);
    }
  };

  const handleUpdateStatus = async (appId, newStatus, reason = null) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/internal-mobility/hr/applications/${appId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
        body: JSON.stringify({ status: newStatus, rejectionReason: reason })
      });
      const data = await res.json();
      if (data.success) {
        setApplications(applications.map(app => app._id === appId ? data.data : app));
        if (selectedApp?._id === appId) {
          setSelectedApp(data.data);
        }
        return true;
      } else {
        alert(data.message);
        return false;
      }
    } catch (error) {
      console.error('Error updating status:', error);
      return false;
    }
  };

  const handleConfirmTransfer = async (appId) => {
    if (!window.confirm('Are you sure you want to confirm this transfer? This will permanently update the employee records.')) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/internal-mobility/hr/applications/${appId}/confirm-transfer`, {
        method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (data.success) {
        alert('Transfer confirmed successfully!');
        fetchInitialData();
        if (selectedApp?._id === appId) setShowAppDetailsModal(false);
      } else alert(data.message || 'Failed to confirm transfer.');
    } catch (error) {
      console.error('Error confirming transfer:', error);
    }
  };

  const handleRejectSubmit = async () => {
    if (!selectedApp) return;
    const success = await handleUpdateStatus(selectedApp._id, 'Rejected', rejectionReason);
    if (success) {
      setShowRejectModal(false);
      setRejectionReason('');
    }
  };

  const getStatusBadge = (status) => {
    const styles = {
      'Draft': { bg: '#f3f4f6', color: '#4b5563' },
      'Published': { bg: '#dcfce7', color: '#16a34a' },
      'Closed': { bg: '#fee2e2', color: '#dc2626' },
      'Applied': { bg: '#e0f2fe', color: '#0284c7' },
      'Under Review': { bg: '#e0e7ff', color: '#4338ca' },
      'Shortlisted': { bg: '#fef3c7', color: '#d97706' },
      'Interview Scheduled': { bg: '#fef08a', color: '#a16207' },
      'Selected': { bg: '#dcfce7', color: '#16a34a' },
      'Rejected': { bg: '#fee2e2', color: '#dc2626' },
      'Withdrawn': { bg: '#f3f4f6', color: '#6b7280' },
      'Transfer Completed': { bg: '#dcfce7', color: '#16a34a' }
    };
    const style = styles[status] || styles['Draft'];
    return (
      <span className="im-status-badge" style={{ backgroundColor: style.bg, color: style.color }}>
        {status}
      </span>
    );
  };

  // Filter logic
  const filteredApps = applications.filter(app => {
    const matchSearch = app.employeeId?.firstName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        app.employeeId?.lastName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        app.employeeId?.employeeCode?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        app.opportunityId?.title?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchDept = filterDepartment ? app.targetDepartmentId?._id === filterDepartment : true;
    const matchStatus = filterStatus ? app.status === filterStatus : true;
    const matchRec = filterRecommendation ? app.managerRecommendation === filterRecommendation : true;
    
    return matchSearch && matchDept && matchStatus && matchRec;
  });

  if (loading) return <div className="im-loading">Loading Internal Mobility...</div>;

  return (
    <div className="im-hr-container">
      <div className="im-header">
        <div className="im-header-title">
          <h2>Internal Mobility Management</h2>
          <p>Manage internal opportunities, applications, and transfers.</p>
        </div>
        {activeTab === 'opportunities' && (
          <button className="im-btn-primary" onClick={() => handleOpenForm()}>
            + Create Opportunity
          </button>
        )}
      </div>

      {successMessage && (
        <div className="im-success-banner" role="status">
          {successMessage}
        </div>
      )}

      <div className="im-tabs-container">
        <button className={`im-tab ${activeTab === 'applications' ? 'active' : ''}`} onClick={() => setActiveTab('applications')}>
          Applications ({applications.length})
        </button>
        <button className={`im-tab ${activeTab === 'opportunities' ? 'active' : ''}`} onClick={() => setActiveTab('opportunities')}>
          Opportunities ({opportunities.length})
        </button>
      </div>

      {activeTab === 'applications' && (
        <div className="im-applications-view">
          {/* Dashboard Summary Cards */}
          <div className="im-summary-cards">
            <div className="im-summary-card">
              <div className="title">Total Apps</div>
              <div className="value">{applications.length}</div>
            </div>
            <div className="im-summary-card">
              <div className="title">Pending Review</div>
              <div className="value">{applications.filter(a => a.managerRecommendation === 'Pending').length}</div>
            </div>
            <div className="im-summary-card">
              <div className="title">Recommended</div>
              <div className="value">{applications.filter(a => a.managerRecommendation === 'Recommended').length}</div>
            </div>
            <div className="im-summary-card">
              <div className="title">Shortlisted</div>
              <div className="value">{applications.filter(a => a.status === 'Shortlisted').length}</div>
            </div>
            <div className="im-summary-card">
              <div className="title">Transfers Pending</div>
              <div className="value">{applications.filter(a => a.status === 'Selected').length}</div>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="im-filters-bar">
            <input 
              type="text" 
              placeholder="Search employee, ID, or job..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="im-input"
            />
            <select value={filterDepartment} onChange={(e) => setFilterDepartment(e.target.value)} className="im-input">
              <option value="">All Target Depts</option>
              {departments.map(d => <option key={d._id} value={d._id}>{d.departmentName}</option>)}
            </select>
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="im-input">
              <option value="">All Statuses</option>
              <option value="Applied">Applied</option>
              <option value="Under Review">Under Review</option>
              <option value="Shortlisted">Shortlisted</option>
              <option value="Interview Scheduled">Interview Scheduled</option>
              <option value="Selected">Selected</option>
              <option value="Rejected">Rejected</option>
              <option value="Transfer Completed">Transfer Completed</option>
            </select>
            <select value={filterRecommendation} onChange={(e) => setFilterRecommendation(e.target.value)} className="im-input">
              <option value="">All Recommendations</option>
              <option value="Pending">Pending</option>
              <option value="Recommended">Recommended</option>
              <option value="Not Recommended">Not Recommended</option>
              <option value="Not Required">Not Required</option>
            </select>
          </div>

          <div className="im-card">
            <div className="im-table-container">
              <table className="im-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Current Role</th>
                    <th>Applied Position</th>
                    <th>Applied Date</th>
                    <th>Manager Rec.</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApps.length > 0 ? filteredApps.map(app => (
                    <tr key={app._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{ width: '32px', height: '32px', background: '#e5e7eb', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', color: '#4b5563', overflow: 'hidden' }}>
                            {app.employeeId?.profileImage ? <img src={app.employeeId.profileImage} alt="" style={{width: '100%', height: '100%', objectFit: 'cover'}} /> : `${app.employeeId?.firstName?.charAt(0)}${app.employeeId?.lastName?.charAt(0)}`}
                          </div>
                          <div>
                            <strong>{app.employeeId?.firstName} {app.employeeId?.lastName}</strong>
                            <div style={{ fontSize: '0.8rem', color: '#6b7280' }}>ID: {app.employeeId?.employeeCode}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: '0.9rem' }}>{app.currentDesignationId?.title}</div>
                        <div style={{ fontSize: '0.8rem', color: '#6b7280' }}>{app.currentDepartmentId?.departmentName}</div>
                      </td>
                      <td>
                        <div style={{ fontSize: '0.9rem' }}>{app.opportunityId?.title}</div>
                        <div style={{ fontSize: '0.8rem', color: '#6b7280' }}>{app.targetDepartmentId?.departmentName}</div>
                      </td>
                      <td>{new Date(app.createdAt).toLocaleDateString()}</td>
                      <td>
                        <div style={{ fontSize: '0.85rem', fontWeight: '500', color: app.managerRecommendation === 'Recommended' ? '#16a34a' : app.managerRecommendation === 'Not Recommended' ? '#dc2626' : app.managerRecommendation === 'Not Required' ? '#4b5563' : '#d97706' }}>
                          {app.managerRecommendation === 'Pending' ? 'Pending Manager Review' : app.managerRecommendation}
                        </div>
                      </td>
                      <td>{getStatusBadge(app.status)}</td>
                      <td>
                        <button className="im-btn-outline" style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem' }} onClick={() => { setSelectedApp(app); setShowAppDetailsModal(true); }}>
                          View
                        </button>
                      </td>
                    </tr>
                  )) : (
                    <tr><td colSpan="7" style={{ textAlign: 'center', padding: '2rem' }}>No applications found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'opportunities' && (
        <div className="im-card">
          <div className="im-table-container">
            <table className="im-table">
              <thead>
                <tr>
                  <th>Job Title</th>
                  <th>Department</th>
                  <th>Designation</th>
                  <th>Vacancies</th>
                  <th>Deadline</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {opportunities.length > 0 ? opportunities.map(opp => (
                  <tr key={opp._id}>
                    <td>
                      <strong>{opp.title}</strong>
                      <div style={{ fontSize: '0.8rem', color: '#6b7280' }}>{opp.employmentType}</div>
                    </td>
                    <td>{opp.departmentId?.departmentName || '-'}</td>
                    <td>{opp.designationId?.designationName || '-'}</td>
                    <td>{opp.vacancies}</td>
                    <td>{new Date(opp.deadline).toLocaleDateString()}</td>
                    <td>{getStatusBadge(opp.status)}</td>
                    <td>
                      <div className="im-actions-flex">
                        <button className="im-btn-icon" onClick={() => handleOpenForm(opp)} title="Edit">
                          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                        </button>
                        <button className="im-btn-icon im-text-danger" onClick={() => handleDelete(opp._id)} title="Delete">
                          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan="7" style={{ textAlign: 'center', padding: '2rem' }}>No internal opportunities found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Application Details Modal */}
      {showAppDetailsModal && selectedApp && (
        <div className="im-modal-overlay" onClick={() => setShowAppDetailsModal(false)}>
          <div className="im-modal-content im-large" onClick={e => e.stopPropagation()}>
            <div className="im-modal-header">
              <h3>Application Details</h3>
              <button className="im-btn-close" onClick={() => setShowAppDetailsModal(false)}>✕</button>
            </div>
            <div className="im-modal-body" style={{ background: '#f9fafb' }}>
              <div className="im-details-grid">
                
                {/* Employee Info */}
                <div className="im-details-section">
                  <h4>Employee Information</h4>
                  <div className="im-info-row"><span>Name:</span> <strong>{selectedApp.employeeId?.firstName} {selectedApp.employeeId?.lastName}</strong></div>
                  <div className="im-info-row"><span>Employee ID:</span> <strong>{selectedApp.employeeId?.employeeCode}</strong></div>
                  <div className="im-info-row"><span>Email:</span> <strong>{selectedApp.employeeId?.email}</strong></div>
                  <div className="im-info-row"><span>Current Dept:</span> <strong>{selectedApp.currentDepartmentId?.departmentName}</strong></div>
                  <div className="im-info-row"><span>Current Desig:</span> <strong>{selectedApp.currentDesignationId?.title}</strong></div>
                </div>

                {/* Opportunity Info */}
                <div className="im-details-section">
                  <h4>Internal Opportunity</h4>
                  <div className="im-info-row"><span>Job Title:</span> <strong>{selectedApp.opportunityId?.title}</strong></div>
                  <div className="im-info-row"><span>Target Dept:</span> <strong>{selectedApp.targetDepartmentId?.departmentName}</strong></div>
                  <div className="im-info-row"><span>Target Desig:</span> <strong>{selectedApp.targetDesignationId?.title}</strong></div>
                  <div className="im-info-row"><span>Location:</span> <strong>{selectedApp.opportunityId?.location || 'Not Specified'}</strong></div>
                </div>

                {/* Application Details */}
                <div className="im-details-section" style={{ gridColumn: '1 / -1' }}>
                  <h4>Application Details</h4>
                  <div className="im-info-row"><span>Applied Date:</span> <strong>{new Date(selectedApp.createdAt).toLocaleDateString()}</strong></div>
                  <div style={{ marginTop: '1rem' }}>
                    <div className="im-label">Reason for Applying</div>
                    <div className="im-value-box">{selectedApp.reason}</div>
                  </div>
                  <div style={{ marginTop: '1rem' }}>
                    <div className="im-label">Relevant Skills</div>
                    <div className="im-value-box">{selectedApp.relevantSkills}</div>
                  </div>
                  {selectedApp.additionalComments && (
                    <div style={{ marginTop: '1rem' }}>
                      <div className="im-label">Additional Comments</div>
                      <div className="im-value-box">{selectedApp.additionalComments}</div>
                    </div>
                  )}
                </div>

                {/* Manager Review */}
                <div className="im-details-section" style={{ gridColumn: '1 / -1' }}>
                  <h4>Manager Review</h4>
                  <div className="im-info-row">
                    <span>Recommendation:</span> 
                    <strong style={{ color: selectedApp.managerRecommendation === 'Recommended' ? '#16a34a' : selectedApp.managerRecommendation === 'Not Recommended' ? '#dc2626' : '#d97706' }}>
                      {selectedApp.managerRecommendation === 'Pending' ? 'Pending Manager Review' : selectedApp.managerRecommendation}
                    </strong>
                  </div>
                  {selectedApp.managerRemarks && (
                    <div style={{ marginTop: '1rem' }}>
                      <div className="im-label">Manager Remarks</div>
                      <div className="im-value-box">{selectedApp.managerRemarks}</div>
                    </div>
                  )}
                </div>
                
                {/* Application Status & HR Actions */}
                <div className="im-details-section" style={{ gridColumn: '1 / -1', borderLeft: '4px solid #3b82f6', background: 'white' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h4>Current Status: {getStatusBadge(selectedApp.status)}</h4>
                    
                    <div className="im-hr-actions">
                      {selectedApp.managerRecommendation === 'Pending' && (
                        <div style={{ color: '#d97706', fontWeight: '500', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span>⏳ Waiting for Manager Review</span>
                        </div>
                      )}

                      {['Recommended', 'Not Recommended', 'Not Required'].includes(selectedApp.managerRecommendation) && ['Applied', 'Under Review'].includes(selectedApp.status) && (
                        <>
                          <button className="im-btn-outline im-text-danger" onClick={() => { setShowRejectModal(true); }}>Reject</button>
                          <button className="im-btn-primary" onClick={() => handleUpdateStatus(selectedApp._id, 'Shortlisted')}>Shortlist</button>
                        </>
                      )}

                      {selectedApp.status === 'Shortlisted' && (
                        <>
                          <button className="im-btn-outline im-text-danger" onClick={() => { setShowRejectModal(true); }}>Reject</button>
                          <button className="im-btn-primary" onClick={() => setInterviewModalApp(selectedApp)}>Schedule Interview</button>
                        </>
                      )}

                      {selectedApp.status === 'Interview Scheduled' && (
                        <>
                          <button className="im-btn-outline im-text-danger" onClick={() => { setShowRejectModal(true); }}>Reject</button>
                          <button className="im-btn-primary" style={{ backgroundColor: '#16a34a' }} onClick={() => handleUpdateStatus(selectedApp._id, 'Selected')}>Select Candidate</button>
                        </>
                      )}

                      {selectedApp.status === 'Selected' && (
                        <button className="im-btn-primary" style={{ backgroundColor: '#4338ca' }} onClick={() => handleConfirmTransfer(selectedApp._id)}>
                          Confirm Internal Transfer
                        </button>
                      )}
                    </div>
                  </div>
                  
                  {selectedApp.rejectionReason && (
                    <div style={{ marginTop: '1rem', background: '#fee2e2', padding: '1rem', borderRadius: '6px' }}>
                      <div className="im-label" style={{ color: '#dc2626' }}>Rejection Reason</div>
                      <div style={{ color: '#991b1b', marginTop: '0.5rem' }}>{selectedApp.rejectionReason}</div>
                    </div>
                  )}
                </div>

              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {showRejectModal && (
        <div className="im-modal-overlay" onClick={() => setShowRejectModal(false)}>
          <div className="im-modal-content" onClick={e => e.stopPropagation()}>
            <div className="im-modal-header">
              <h3>Reject Application?</h3>
              <button className="im-btn-close" onClick={() => setShowRejectModal(false)}>✕</button>
            </div>
            <div className="im-modal-body">
              <div className="im-form-group im-full-width">
                <label>Optional Rejection Reason</label>
                <textarea 
                  rows="4" 
                  value={rejectionReason} 
                  onChange={e => setRejectionReason(e.target.value)} 
                  className="im-input"
                  placeholder="Explain why this application was rejected..."
                ></textarea>
              </div>
            </div>
            <div className="im-modal-footer">
              <button className="im-btn-outline" onClick={() => setShowRejectModal(false)}>Cancel</button>
              <button className="im-btn-primary" style={{ backgroundColor: '#dc2626' }} onClick={handleRejectSubmit}>Reject Application</button>
            </div>
          </div>
        </div>
      )}

      {/* Opportunity Form Modal */}
      {showFormModal && (
        <div className="im-modal-overlay" onClick={handleCloseFormModal}>
          <div className="im-modal-content" onClick={e => e.stopPropagation()}>
            <div className="im-modal-header">
              <h3>{editingId ? 'Edit Opportunity' : 'Create Internal Opportunity'}</h3>
              <button type="button" className="im-btn-close" onClick={handleCloseFormModal} disabled={isSubmitting}>✕</button>
            </div>
            <div className="im-modal-body">
              {formError && (
                <div className="im-form-error" role="alert">
                  {formError}
                </div>
              )}
              <form noValidate onSubmit={handleSubmit} className="im-form-grid">
                <div className="im-form-group">
                  <label>Job Title *</label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={e => handleFormFieldChange('title', e.target.value)}
                    onBlur={() => handleFormFieldBlur('title')}
                    maxLength={100}
                    required
                    className={`im-input ${fieldErrors.title ? 'im-input-error' : ''}`}
                  />
                  {fieldErrors.title && <span className="im-field-error">{fieldErrors.title}</span>}
                </div>
                
                <div className="im-form-group">
                  <label>Department *</label>
                  <select
                    value={formData.departmentId}
                    onChange={e => handleFormFieldChange('departmentId', e.target.value)}
                    onBlur={() => handleFormFieldBlur('departmentId')}
                    required
                    className={`im-input ${fieldErrors.departmentId ? 'im-input-error' : ''}`}
                  >
                    <option value="">Select Department</option>
                    {activeDepartments.map(d => <option key={d._id} value={d._id}>{d.departmentName}</option>)}
                  </select>
                  {fieldErrors.departmentId && <span className="im-field-error">{fieldErrors.departmentId}</span>}
                </div>
                
                <div className="im-form-group">
                  <label>Designation *</label>
                  <select
                    value={formData.designationId}
                    onChange={e => handleFormFieldChange('designationId', e.target.value)}
                    onBlur={() => handleFormFieldBlur('designationId')}
                    required
                    className={`im-input ${fieldErrors.designationId ? 'im-input-error' : ''}`}
                    disabled={!formData.departmentId}
                  >
                    <option value="">{formData.departmentId ? 'Select Designation' : 'Select a Department First'}</option>
                    {getFilteredDesignations(formData.departmentId).map(d => (
                      <option key={d._id} value={d._id}>{d.designationName}</option>
                    ))}
                  </select>
                  {fieldErrors.designationId && <span className="im-field-error">{fieldErrors.designationId}</span>}
                </div>

                <div className="im-form-group">
                  <label>Employment Type *</label>
                  <select
                    value={formData.employmentType}
                    onChange={e => handleFormFieldChange('employmentType', e.target.value)}
                    onBlur={() => handleFormFieldBlur('employmentType')}
                    className={`im-input ${fieldErrors.employmentType ? 'im-input-error' : ''}`}
                  >
                    <option value="Full-time">Full-time</option>
                    <option value="Part-time">Part-time</option>
                    <option value="Contract">Contract</option>
                    <option value="Internship">Internship</option>
                  </select>
                  {fieldErrors.employmentType && <span className="im-field-error">{fieldErrors.employmentType}</span>}
                </div>

                <div className="im-form-group">
                  <label>Vacancies *</label>
                  <input
                    type="number"
                    min="1"
                    max={MAX_VACANCIES}
                    step="1"
                    value={formData.vacancies}
                    onChange={e => handleFormFieldChange('vacancies', e.target.value, Boolean(e.target.validity?.badInput))}
                    onBlur={() => handleFormFieldBlur('vacancies')}
                    required
                    className={`im-input ${fieldErrors.vacancies ? 'im-input-error' : ''}`}
                  />
                  {fieldErrors.vacancies && <span className="im-field-error">{fieldErrors.vacancies}</span>}
                </div>

                <div className="im-form-group">
                  <label>Experience Required (Years) *</label>
                  <input
                    type="text"
                    placeholder="e.g., 2 or 1.5"
                    value={formData.experienceRequired}
                    onChange={e => handleFormFieldChange('experienceRequired', e.target.value)}
                    onBlur={() => handleFormFieldBlur('experienceRequired')}
                    required
                    className={`im-input ${fieldErrors.experienceRequired ? 'im-input-error' : ''}`}
                  />
                  {fieldErrors.experienceRequired && <span className="im-field-error">{fieldErrors.experienceRequired}</span>}
                </div>

                <div className="im-form-group">
                  <label>Required Skills (comma separated) *</label>
                  <input
                    type="text"
                    placeholder="e.g., Java, Python, React.js, SQL"
                    value={formData.requiredSkills}
                    onChange={e => handleFormFieldChange('requiredSkills', e.target.value)}
                    onBlur={() => handleFormFieldBlur('requiredSkills')}
                    required
                    className={`im-input ${fieldErrors.requiredSkills ? 'im-input-error' : ''}`}
                  />
                  {fieldErrors.requiredSkills && <span className="im-field-error">{fieldErrors.requiredSkills}</span>}
                </div>

                <div className="im-form-group">
                  <label>Application Deadline *</label>
                  <input
                    type="date"
                    min={getTodayDateString()}
                    value={formData.deadline}
                    onChange={e => handleFormFieldChange('deadline', e.target.value)}
                    onBlur={() => handleFormFieldBlur('deadline')}
                    required
                    className={`im-input ${fieldErrors.deadline ? 'im-input-error' : ''}`}
                  />
                  {fieldErrors.deadline && <span className="im-field-error">{fieldErrors.deadline}</span>}
                </div>

                <div className="im-form-group">
                  <label>Status *</label>
                  <select
                    value={formData.status}
                    onChange={e => handleFormFieldChange('status', e.target.value)}
                    onBlur={() => handleFormFieldBlur('status')}
                    className={`im-input ${fieldErrors.status ? 'im-input-error' : ''}`}
                  >
                    <option value="Draft">Draft</option>
                    <option value="Published">Published</option>
                    <option value="Closed">Closed</option>
                  </select>
                  {fieldErrors.status && <span className="im-field-error">{fieldErrors.status}</span>}
                </div>

                <div className="im-form-group im-full-width">
                  <label>Job Description *</label>
                  <textarea
                    rows="3"
                    maxLength={10000}
                    value={formData.description}
                    onChange={e => handleFormFieldChange('description', e.target.value)}
                    onBlur={() => handleFormFieldBlur('description')}
                    required
                    className={`im-input ${fieldErrors.description ? 'im-input-error' : ''}`}
                  ></textarea>
                  {fieldErrors.description && <span className="im-field-error">{fieldErrors.description}</span>}
                </div>

                <div className="im-form-group im-full-width">
                  <label>Responsibilities *</label>
                  <textarea
                    rows="3"
                    maxLength={5000}
                    value={formData.responsibilities}
                    onChange={e => handleFormFieldChange('responsibilities', e.target.value)}
                    onBlur={() => handleFormFieldBlur('responsibilities')}
                    required
                    className={`im-input ${fieldErrors.responsibilities ? 'im-input-error' : ''}`}
                  ></textarea>
                  {fieldErrors.responsibilities && <span className="im-field-error">{fieldErrors.responsibilities}</span>}
                </div>

                <div className="im-form-group im-full-width">
                  <label>Qualifications *</label>
                  <textarea
                    rows="3"
                    maxLength={5000}
                    value={formData.qualifications}
                    onChange={e => handleFormFieldChange('qualifications', e.target.value)}
                    onBlur={() => handleFormFieldBlur('qualifications')}
                    required
                    className={`im-input ${fieldErrors.qualifications ? 'im-input-error' : ''}`}
                  ></textarea>
                  {fieldErrors.qualifications && <span className="im-field-error">{fieldErrors.qualifications}</span>}
                </div>
              </form>
            </div>
            <div className="im-modal-footer">
              <button type="button" className="im-btn-outline" onClick={handleCloseFormModal} disabled={isSubmitting}>Cancel</button>
              <button
                type="button"
                className="im-btn-primary"
                onClick={handleSubmit}
                disabled={isSubmitting || !isFormValid}
              >
                {isSubmitting ? 'Saving...' : 'Save Opportunity'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Interview Modal */}
      {interviewModalApp && (
        <ScheduleInternalInterviewModal
          application={{ ...interviewModalApp, opportunityId: interviewModalApp.opportunityId._id }}
          onClose={() => setInterviewModalApp(null)}
          onSuccess={(interview) => {
            handleUpdateStatus(interviewModalApp._id, 'Interview Scheduled');
            setInterviewModalApp(null);
            alert('Interview scheduled successfully');
          }}
        />
      )}
    </div>
  );
};

export default HRInternalMobility;
