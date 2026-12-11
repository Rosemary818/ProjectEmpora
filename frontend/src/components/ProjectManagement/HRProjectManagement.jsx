import React, { useState, useEffect, useRef } from 'react';
import './HRProjectManagement.css';
import { API_BASE_URL } from '../../config/api';

const EMPTY_FIELD_ERRORS = {
  name: '',
  description: '',
  departmentId: '',
  startDate: '',
  endDate: '',
  managerId: '',
  requiredSkills: '',
  experienceRequired: ''
};

const EMPTY_FORM_DATA = {
  name: '',
  description: '',
  startDate: '',
  endDate: '',
  departmentId: '',
  managerId: '',
  requiredSkills: '',
  experienceRequired: ''
};

const HRProjectManagement = () => {
  const [projects, setProjects] = useState([]);
  const [managers, setManagers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState(EMPTY_FIELD_ERRORS);
  const [submitError, setSubmitError] = useState('');
  
  const [formData, setFormData] = useState(EMPTY_FORM_DATA);

  const isSubmittingRef = useRef(false);
  const successTimerRef = useRef(null);

  useEffect(() => {
    fetchData();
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

  const getTodayDateString = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const todayDateStr = getTodayDateString();

  const isValidDateInput = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(year, month - 1, day);
    return (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    );
  };

  const fetchData = async (showLoader = true) => {
    try {
      if (showLoader) setLoading(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('accessToken')}` };
      
      const [projectsRes, usersRes, deptRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/projects`, { headers }),
        fetch(`${API_BASE_URL}/api/admin/employees`, { headers }),
        fetch(`${API_BASE_URL}/api/departments`, { headers })
      ]);
      
      const projectsData = await projectsRes.json();
      const usersData = await usersRes.json();
      const deptData = await deptRes.json();
      
      if (projectsRes.ok) {
        setProjects(projectsData.data);
        setError('');
      } else {
        setError(projectsData.message || 'Failed to fetch projects');
      }
      
      if (usersRes.ok) {
        // Filter out only managers
        const allManagers = usersData.data.filter(u => u.role === 'Manager' && u.status === 'Active');
        setManagers(allManagers);
      }

      if (deptRes.ok) {
        setDepartments(deptData.data);
      }
      
    } catch (err) {
      setError('Network error');
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  const getFilteredManagersForDept = (deptId) => {
    return deptId
      ? managers.filter(m => {
          const mDeptId = typeof m.departmentId === 'object' && m.departmentId !== null ? m.departmentId._id : m.departmentId;
          return mDeptId === deptId;
        })
      : managers;
  };

  const filteredManagers = getFilteredManagersForDept(formData.departmentId);

  const validateField = (name, value, currentData = formData, todayStr = getTodayDateString()) => {
    if (name === 'name') {
      const raw = typeof value === 'string' ? value : '';
      const trimmed = raw.trim();

      if (!trimmed) {
        return raw.length > 0
          ? 'Project name cannot be empty or contain only spaces'
          : 'Project name is required';
      }
      if (/\s{2,}/.test(trimmed)) {
        return 'Project name cannot contain multiple consecutive spaces';
      }
      if (!/^[A-Za-z0-9 &._()+/:-]+$/.test(trimmed)) {
        return 'Project name contains invalid special characters';
      }
      if (!/[A-Za-z]/.test(trimmed)) {
        return /^\d+$/.test(trimmed)
          ? 'Project name cannot contain numbers only; it must include at least one letter'
          : 'Project name must contain at least one alphabetic character';
      }
      if (/^[-]|[-]$/.test(trimmed) || /-\s*-/.test(trimmed)) {
        return 'Hyphens must be placed appropriately within the project name';
      }
      if (trimmed.length < 2) {
        return 'Project name must be at least 2 characters';
      }
      if (trimmed.length > 100) {
        return 'Project name cannot exceed 100 characters';
      }

      const isDuplicate = projects.some(
        (p) => (p.name || '').trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (isDuplicate) {
        return 'A project with this name already exists';
      }
      return '';
    }

    if (name === 'description') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') return '';
      if (raw.trim().length === 0) {
        return 'Description cannot contain only spaces';
      }
      const normalized = raw.trim().replace(/\s+/g, ' ');
      if (!/[A-Za-z]/.test(normalized)) {
        if (/^-\d+(\.\d+)?$/.test(normalized)) {
          return 'Description cannot be a negative number and must contain at least one alphabetic character';
        }
        if (/^\d+(\.\d+)?$/.test(normalized)) {
          return 'Description cannot contain numbers only and must contain at least one alphabetic character';
        }
        if (!/[A-Za-z0-9]/.test(normalized)) {
          return 'Description cannot contain special characters alone and must contain at least one alphabetic character';
        }
        return 'Description must contain at least one alphabetic character';
      }
      if (normalized.length > 500) {
        return 'Description cannot exceed 500 characters';
      }
      return '';
    }

    if (name === 'departmentId') {
      if (!value) return '';
      const isValidDept = departments.some((d) => d._id === value);
      if (!isValidDept) {
        return 'Please select a valid existing department';
      }
      return '';
    }

    if (name === 'startDate') {
      if (!value) return 'Start date is required';
      if (!isValidDateInput(value)) return 'Please enter a valid start date';
      if (value < todayStr) return 'Start date cannot be in the past. Please select today or a future date';
      return '';
    }

    if (name === 'endDate') {
      if (!value) return 'End date is required';
      if (!isValidDateInput(value)) return 'Please enter a valid end date';
      if (value < todayStr) return 'End date cannot be in the past. Please select today or a future date';
      if (currentData.startDate && isValidDateInput(currentData.startDate) && value < currentData.startDate) {
        return 'End date cannot be earlier than start date';
      }
      return '';
    }

    if (name === 'managerId') {
      if (!value) return '';
      const eligibleManagers = getFilteredManagersForDept(currentData.departmentId);
      const isValidMgr = eligibleManagers.some(
        (m) => m._id === value && m.role === 'Manager' && m.status === 'Active'
      );
      if (!isValidMgr) {
        return 'Please select a valid active Manager account';
      }
      return '';
    }

    if (name === 'requiredSkills') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') return '';
      if (raw.trim().length === 0) {
        return 'Required skills cannot contain only spaces';
      }

      const items = raw.split(',');
      const seen = new Set();
      for (const item of items) {
        const cleaned = item.trim().replace(/\s+/g, ' ');
        if (!cleaned) {
          return 'Skills cannot contain empty values (remove extra commas)';
        }
        if (!/^[A-Za-z0-9 .+#/-]+$/.test(cleaned)) {
          return `Invalid skill "${cleaned}": unsupported symbols are not allowed`;
        }
        if (!/[A-Za-z]/.test(cleaned)) {
          return `Invalid skill "${cleaned}": numbers-only or symbol-only skills are not allowed`;
        }
        const key = cleaned.toLowerCase();
        if (seen.has(key)) {
          return `Duplicate skill "${cleaned}" is not allowed`;
        }
        seen.add(key);
      }
      return '';
    }

    if (name === 'experienceRequired') {
      const raw = typeof value === 'string' ? value : '';
      const trimmed = raw.trim();
      if (!trimmed) {
        return 'Experience required is required';
      }
      if (/^-\d+(\.\d+)?$/.test(trimmed)) {
        return 'Experience required cannot be negative';
      }
      if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
        return 'Experience required must be a valid non-negative number (no letters or special characters)';
      }
      const num = Number(trimmed);
      if (isNaN(num) || num < 0) {
        return 'Experience required must be a valid non-negative number';
      }
      if (num > 50) {
        return 'Experience required cannot exceed 50 years';
      }
      return '';
    }

    return '';
  };

  const validateAllFields = (dataToValidate, todayStr = getTodayDateString()) => ({
    name: validateField('name', dataToValidate.name, dataToValidate, todayStr),
    description: validateField('description', dataToValidate.description, dataToValidate, todayStr),
    departmentId: validateField('departmentId', dataToValidate.departmentId, dataToValidate, todayStr),
    startDate: validateField('startDate', dataToValidate.startDate, dataToValidate, todayStr),
    endDate: validateField('endDate', dataToValidate.endDate, dataToValidate, todayStr),
    managerId: validateField('managerId', dataToValidate.managerId, dataToValidate, todayStr),
    requiredSkills: validateField('requiredSkills', dataToValidate.requiredSkills, dataToValidate, todayStr),
    experienceRequired: validateField('experienceRequired', dataToValidate.experienceRequired, dataToValidate, todayStr)
  });

  const isFormValid = !Object.values(validateAllFields(formData)).some(Boolean);

  const handleInputChange = (e) => {
    const { name } = e.target;
    let { value } = e.target;

    if (name === 'name') {
      value = value.replace(/\s{2,}/g, ' ');
    }

    const nextFormData =
      name === 'departmentId'
        ? { ...formData, departmentId: value, managerId: '' }
        : { ...formData, [name]: value };

    setFormData(nextFormData);
    if (submitError) setSubmitError('');

    const currentToday = getTodayDateString();
    if (name in EMPTY_FIELD_ERRORS) {
      const liveErr = validateField(name, value, nextFormData, currentToday);
      setFieldErrors((prev) => {
        const updated = { ...prev, [name]: liveErr };
        if (name === 'departmentId') {
          updated.managerId = '';
        }
        if (name === 'startDate' && (nextFormData.endDate !== '' || prev.endDate)) {
          updated.endDate = validateField('endDate', nextFormData.endDate, nextFormData, currentToday);
        }
        return updated;
      });
    }
  };

  const handleFieldBlur = (e) => {
    const { name, value } = e.target;
    let nextValue = value;

    if (name === 'name' && value.trim().length > 0) {
      nextValue = value.trim().replace(/\s{2,}/g, ' ');
    } else if (name === 'description' && value.trim().length > 0) {
      nextValue = value.trim().replace(/\s+/g, ' ');
    } else if (name === 'experienceRequired' && value.trim().length > 0) {
      nextValue = value.trim();
    } else if (name === 'requiredSkills' && value.trim().length > 0) {
      nextValue = value.trim();
    }

    const nextFormData = nextValue !== value ? { ...formData, [name]: nextValue } : formData;
    if (nextValue !== value) {
      setFormData(nextFormData);
    }

    if (name in EMPTY_FIELD_ERRORS) {
      const blurErr = validateField(name, nextValue, nextFormData, getTodayDateString());
      setFieldErrors((prev) => ({ ...prev, [name]: blurErr }));
    }
  };

  const openCreateModal = () => {
    setFormData(EMPTY_FORM_DATA);
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setSubmitError('');
    setSuccessMessage('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setSubmitError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    const preparedData = {
      ...formData,
      name:
        formData.name.trim().length > 0
          ? formData.name.trim().replace(/\s{2,}/g, ' ')
          : formData.name,
      description:
        formData.description.trim().length > 0
          ? formData.description.trim().replace(/\s+/g, ' ')
          : formData.description,
      experienceRequired: formData.experienceRequired.trim(),
      requiredSkills:
        formData.requiredSkills.trim().length > 0
          ? formData.requiredSkills.trim()
          : formData.requiredSkills
    };

    setFormData(preparedData);
    setSubmitError('');

    const currentToday = getTodayDateString();
    const errors = validateAllFields(preparedData, currentToday);
    setFieldErrors(errors);

    if (Object.values(errors).some(Boolean)) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    
    try {
      const payload = { ...preparedData };
      if (typeof payload.requiredSkills === 'string' && payload.requiredSkills.trim() !== '') {
        payload.requiredSkills = payload.requiredSkills
          .split(',')
          .map(s => s.trim().replace(/\s+/g, ' '));
      } else {
        payload.requiredSkills = [];
      }

      const res = await fetch(`${API_BASE_URL}/api/projects`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(payload)
      });
      
      const data = await res.json();
      if (res.ok) {
        closeModal();
        setFormData(EMPTY_FORM_DATA);
        showSuccess(data.message || 'Project created successfully');
        fetchData(false);
      } else {
        if (data.errors && typeof data.errors === 'object') {
          setFieldErrors((prev) => ({
            ...prev,
            name: data.errors.name || prev.name,
            description: data.errors.description || prev.description,
            departmentId: data.errors.departmentId || prev.departmentId,
            startDate: data.errors.startDate || prev.startDate,
            endDate: data.errors.endDate || prev.endDate,
            managerId: data.errors.managerId || prev.managerId,
            requiredSkills: data.errors.requiredSkills || prev.requiredSkills,
            experienceRequired: data.errors.experienceRequired || prev.experienceRequired
          }));
          if (Object.keys(data.errors).length === 0) {
            setSubmitError(data.message || data.error || 'Failed to create project');
          }
        } else {
          setSubmitError(data.message || data.error || 'Failed to create project');
        }
      }
    } catch (err) {
      setSubmitError('Network error. Please try again.');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (loading) return <div className="hrpm-loading">Loading projects...</div>;

  return (
    <div className="hrpm-container">
      <div className="hrpm-header">
        <div>
          <h2>Project Management</h2>
          <p className="hrpm-subtitle">Create and oversee organizational projects</p>
        </div>
        <button className="hrpm-btn-primary" onClick={openCreateModal}>
          + Create Project
        </button>
      </div>

      {error && <div className="hrpm-alert-danger">{error}</div>}
      {successMessage && <div className="hrpm-alert-success">{successMessage}</div>}

      <div className="hrpm-card">
        <div className="hrpm-table-wrapper">
          <table className="hrpm-table">
            <thead>
              <tr>
                <th>Project Name</th>
                <th>Department</th>
                <th>Project Manager</th>
                <th>Status</th>
                <th>Timeline</th>
                <th>Team Size</th>
              </tr>
            </thead>
            <tbody>
              {projects.map(project => (
                <tr key={project._id}>
                  <td>
                    <div className="hrpm-name">{project.name}</div>
                    <div className="hrpm-desc">{(project.description || '').substring(0, 50)}{(project.description || '').length > 50 ? '...' : ''}</div>
                  </td>
                  <td>
                    <div className="hrpm-dept">{project.departmentId ? (departments.find(d => d._id === (typeof project.departmentId === 'object' ? project.departmentId._id : project.departmentId))?.departmentName || 'Not Set') : 'Not Set'}</div>
                  </td>
                  <td>
                    {project.managerId ? (
                      <div className="hrpm-manager-info">
                        <div className="hrpm-avatar">
                          {project.managerId.profileImage ? (
                            <img src={project.managerId.profileImage} alt="" />
                          ) : (
                            <span>{project.managerId.firstName[0]}{project.managerId.lastName[0]}</span>
                          )}
                        </div>
                        <span>{project.managerId.firstName} {project.managerId.lastName}</span>
                      </div>
                    ) : 'Unassigned'}
                  </td>
                  <td>
                    <span className={`hrpm-status hrpm-status-${project.status.replace(/\s+/g, '').toLowerCase()}`}>
                      {project.status}
                    </span>
                  </td>
                  <td>
                    <div className="hrpm-date">{new Date(project.startDate).toLocaleDateString()} - {new Date(project.endDate).toLocaleDateString()}</div>
                  </td>
                  <td>
                    <div className="hrpm-team-size">{project.teamMembers?.length || 0} Members</div>
                  </td>
                </tr>
              ))}
              {projects.length === 0 && (
                <tr>
                  <td colSpan="6" className="hrpm-empty">No projects found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Modal */}
      {isModalOpen && (
        <div className="hrpm-modal-overlay">
          <div className="hrpm-modal">
            <div className="hrpm-modal-header">
              <h3>Create New Project</h3>
              <button type="button" className="hrpm-modal-close" onClick={closeModal}>&times;</button>
            </div>
            <form onSubmit={handleSubmit} className="hrpm-modal-body" noValidate>
              {submitError && (
                <div className="hrpm-alert-danger">{submitError}</div>
              )}
              <div className="hrpm-form-group">
                <label>Project Name</label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  onBlur={handleFieldBlur}
                  aria-invalid={Boolean(fieldErrors.name)}
                />
                {fieldErrors.name && <span className="hrpm-field-error">{fieldErrors.name}</span>}
              </div>
              
              <div className="hrpm-form-group">
                <label>Description</label>
                <textarea
                  name="description"
                  rows="3"
                  value={formData.description}
                  onChange={handleInputChange}
                  onBlur={handleFieldBlur}
                  aria-invalid={Boolean(fieldErrors.description)}
                ></textarea>
                {fieldErrors.description && <span className="hrpm-field-error">{fieldErrors.description}</span>}
              </div>
              
              <div className="hrpm-form-group">
                <label>Department</label>
                <select
                  name="departmentId"
                  value={formData.departmentId}
                  onChange={handleInputChange}
                  onBlur={handleFieldBlur}
                  aria-invalid={Boolean(fieldErrors.departmentId)}
                >
                  <option value="">Select a Department (Optional)</option>
                  {departments.map(d => (
                    <option key={d._id} value={d._id}>{d.departmentName}</option>
                  ))}
                </select>
                {fieldErrors.departmentId && <span className="hrpm-field-error">{fieldErrors.departmentId}</span>}
              </div>

              <div className="hrpm-form-row">
                <div className="hrpm-form-group">
                  <label>Start Date</label>
                  <input
                    type="date"
                    name="startDate"
                    min={todayDateStr}
                    value={formData.startDate}
                    onChange={handleInputChange}
                    onBlur={handleFieldBlur}
                    aria-invalid={Boolean(fieldErrors.startDate)}
                  />
                  {fieldErrors.startDate && <span className="hrpm-field-error">{fieldErrors.startDate}</span>}
                </div>
                <div className="hrpm-form-group">
                  <label>End Date</label>
                  <input
                    type="date"
                    name="endDate"
                    min={formData.startDate && formData.startDate >= todayDateStr ? formData.startDate : todayDateStr}
                    value={formData.endDate}
                    onChange={handleInputChange}
                    onBlur={handleFieldBlur}
                    aria-invalid={Boolean(fieldErrors.endDate)}
                  />
                  {fieldErrors.endDate && <span className="hrpm-field-error">{fieldErrors.endDate}</span>}
                </div>
              </div>

              <div className="hrpm-form-row">
                <div className="hrpm-form-group">
                  <label>Assign Manager</label>
                  <select
                    name="managerId"
                    value={formData.managerId}
                    onChange={handleInputChange}
                    onBlur={handleFieldBlur}
                    aria-invalid={Boolean(fieldErrors.managerId)}
                  >
                    <option value="">Select a Manager...</option>
                    {filteredManagers.map(m => (
                      <option key={m._id} value={m._id}>{m.firstName} {m.lastName}</option>
                    ))}
                  </select>
                  {fieldErrors.managerId && <span className="hrpm-field-error">{fieldErrors.managerId}</span>}
                </div>
              </div>

              <div className="hrpm-form-row">
                <div className="hrpm-form-group">
                  <label>Required Skills (comma separated)</label>
                  <input
                    type="text"
                    name="requiredSkills"
                    placeholder="e.g. React, Node.js, MongoDB"
                    value={formData.requiredSkills}
                    onChange={handleInputChange}
                    onBlur={handleFieldBlur}
                    aria-invalid={Boolean(fieldErrors.requiredSkills)}
                  />
                  {fieldErrors.requiredSkills && <span className="hrpm-field-error">{fieldErrors.requiredSkills}</span>}
                </div>
                <div className="hrpm-form-group">
                  <label>Experience Required</label>
                  <input
                    type="text"
                    name="experienceRequired"
                    placeholder="e.g. 3"
                    value={formData.experienceRequired}
                    onChange={handleInputChange}
                    onBlur={handleFieldBlur}
                    aria-invalid={Boolean(fieldErrors.experienceRequired)}
                  />
                  {fieldErrors.experienceRequired && <span className="hrpm-field-error">{fieldErrors.experienceRequired}</span>}
                </div>
              </div>

              <div className="hrpm-modal-footer">
                <button type="button" className="hrpm-btn-secondary" onClick={closeModal}>Cancel</button>
                <button type="submit" className="hrpm-btn-primary" disabled={isSubmitting || !isFormValid}>
                  {isSubmitting ? 'Creating...' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default HRProjectManagement;
