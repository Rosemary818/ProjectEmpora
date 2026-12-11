import React, { useState, useEffect, useRef } from 'react';
import './PolicyKnowledgeHub.css';

const CATEGORIES = [
  'Leave',
  'Attendance',
  'Work From Home',
  'Code of Conduct',
  'IT & Security',
  'Holiday',
  'Travel',
  'Payroll & Salary',
  'Employee Benefits',
  'General HR'
];

const EMPTY_FIELD_ERRORS = {
  title: '',
  category: '',
  description: '',
  content: '',
  status: ''
};

const PolicyForm = ({ policy, existingPolicies = [], onSave, onCancel }) => {
  const [formData, setFormData] = useState({
    title: '',
    category: CATEGORIES[0],
    description: '',
    content: '',
    status: 'Active'
  });

  const [fieldErrors, setFieldErrors] = useState(EMPTY_FIELD_ERRORS);
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (policy) {
      setFormData({
        title: policy.title || '',
        category: policy.category || CATEGORIES[0],
        description: policy.description || '',
        content: policy.content || '',
        status: policy.status || 'Active'
      });
    } else {
      setFormData({
        title: '',
        category: CATEGORIES[0],
        description: '',
        content: '',
        status: 'Active'
      });
    }
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setSubmitError('');
  }, [policy]);

  const validateField = (name, value) => {
    if (name === 'title') {
      const raw = typeof value === 'string' ? value : '';
      if (raw.trim().length === 0) {
        return raw.length > 0
          ? 'Policy title cannot be empty or contain only spaces'
          : 'Policy title is required';
      }

      const normalized = raw.trim().replace(/\s+/g, ' ');
      if (!/^[A-Za-z0-9 ,.:;'"()&/!?-]+$/.test(normalized)) {
        return 'Policy title can only contain letters, numbers, spaces, and standard punctuation';
      }
      if (!/[A-Za-z]/.test(normalized)) {
        return /^\d+$/.test(normalized)
          ? 'Policy title cannot contain numbers only; it must include at least one letter'
          : 'Policy title must contain at least one alphabetic character';
      }
      if (normalized.length < 3) {
        return 'Policy title must be at least 3 characters';
      }
      if (normalized.length > 100) {
        return 'Policy title cannot exceed 100 characters';
      }

      const isDuplicate = existingPolicies.some(
        (p) =>
          (!policy || p._id !== policy._id) &&
          (p.title || '').trim().toLowerCase() === normalized.toLowerCase()
      );
      if (isDuplicate) {
        return 'A policy with this title already exists';
      }
      return '';
    }

    if (name === 'category') {
      if (!value) {
        return 'Please select a policy category';
      }
      if (!CATEGORIES.includes(value)) {
        return 'Please select a valid policy category';
      }
      return '';
    }

    if (name === 'description') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') return '';
      if (raw.trim().length === 0) {
        return 'Short description cannot contain only spaces';
      }
      const normalized = raw.trim().replace(/\s+/g, ' ');
      if (!/[A-Za-z]/.test(normalized)) {
        if (/^-\d+(\.\d+)?$/.test(normalized)) {
          return 'Short description cannot be a negative number and must contain at least one alphabetic character';
        }
        if (/^\d+(\.\d+)?$/.test(normalized)) {
          return 'Short description cannot contain numbers only and must contain at least one alphabetic character';
        }
        if (!/[A-Za-z0-9]/.test(normalized)) {
          return 'Short description cannot contain special characters alone and must contain at least one alphabetic character';
        }
        return 'Short description must contain at least one alphabetic character';
      }
      if (normalized.length > 250) {
        return 'Short description cannot exceed 250 characters';
      }
      return '';
    }

    if (name === 'content') {
      const raw = typeof value === 'string' ? value : '';
      if (raw.trim().length === 0) {
        return raw.length > 0
          ? 'Policy content cannot be empty or contain only spaces'
          : 'Policy content is required';
      }
      const normalized = raw
        .trim()
        .replace(/[^\S\r\n]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n');

      if (!/[A-Za-z]/.test(normalized)) {
        if (/^-?\d+(\.\d+)?$/.test(normalized)) {
          return 'Policy content cannot contain numbers only; it must include meaningful text';
        }
        if (!/[A-Za-z0-9]/.test(normalized)) {
          return 'Policy content cannot contain special characters alone; it must include meaningful text';
        }
        return 'Policy content must contain meaningful alphabetic text';
      }
      if (normalized.length < 10) {
        return 'Policy content must be at least 10 characters';
      }
      if (normalized.length > 10000) {
        return 'Policy content cannot exceed 10,000 characters';
      }
      return '';
    }

    if (name === 'status') {
      if (!['Active', 'Inactive'].includes(value)) {
        return 'Status must be Active or Inactive';
      }
      return '';
    }

    return '';
  };

  const validateAllFields = (dataToValidate) => ({
    title: validateField('title', dataToValidate.title),
    category: validateField('category', dataToValidate.category),
    description: validateField('description', dataToValidate.description),
    content: validateField('content', dataToValidate.content),
    status: validateField('status', dataToValidate.status)
  });

  const isFormValid = !Object.values(validateAllFields(formData)).some(Boolean);

  const handleChange = (e) => {
    const { name } = e.target;
    let { value } = e.target;

    if (name === 'title') {
      value = value.replace(/\s{2,}/g, ' ');
    }

    setFormData(prev => ({ ...prev, [name]: value }));
    if (submitError) setSubmitError('');

    if (name in EMPTY_FIELD_ERRORS) {
      const liveErr = validateField(name, value);
      setFieldErrors(prev => ({ ...prev, [name]: liveErr }));
    }
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    let nextValue = value;

    if ((name === 'title' || name === 'description') && value.trim().length > 0) {
      nextValue = value.trim().replace(/\s+/g, ' ');
    } else if (name === 'content' && value.trim().length > 0) {
      nextValue = value
        .trim()
        .replace(/[^\S\r\n]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n');
    }

    if (nextValue !== value) {
      setFormData(prev => ({ ...prev, [name]: nextValue }));
    }

    if (name in EMPTY_FIELD_ERRORS) {
      const blurErr = validateField(name, nextValue);
      setFieldErrors(prev => ({ ...prev, [name]: blurErr }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    const preparedData = {
      ...formData,
      title:
        formData.title.trim().length > 0
          ? formData.title.trim().replace(/\s+/g, ' ')
          : formData.title,
      description:
        formData.description.trim().length > 0
          ? formData.description.trim().replace(/\s+/g, ' ')
          : formData.description,
      content:
        formData.content.trim().length > 0
          ? formData.content
              .trim()
              .replace(/[^\S\r\n]{2,}/g, ' ')
              .replace(/\n{3,}/g, '\n\n')
          : formData.content
    };

    setFormData(preparedData);
    setSubmitError('');

    const errors = validateAllFields(preparedData);
    setFieldErrors(errors);

    if (Object.values(errors).some(Boolean)) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await onSave(preparedData, policy?._id);
      if (result && !result.ok) {
        if (result.errors && typeof result.errors === 'object') {
          setFieldErrors(prev => ({
            ...prev,
            title: result.errors.title || prev.title,
            category: result.errors.category || prev.category,
            description: result.errors.description || prev.description,
            content: result.errors.content || prev.content,
            status: result.errors.status || prev.status
          }));
          if (Object.keys(result.errors).length === 0) {
            setSubmitError(result.message || 'Failed to save policy');
          }
        } else {
          setSubmitError(result.message || 'Failed to save policy');
        }
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="pkh-form">
      <h2 style={{ marginBottom: '2rem' }}>
        {policy ? 'Edit Policy' : 'Create New Policy'}
      </h2>

      <form onSubmit={handleSubmit} noValidate>
        {submitError && <div className="pkh-alert-danger">{submitError}</div>}

        <div className="pkh-form-group">
          <label className="pkh-form-label">Policy Title *</label>
          <input 
            type="text" 
            name="title"
            value={formData.title}
            onChange={handleChange}
            onBlur={handleBlur}
            className="pkh-form-input"
            placeholder="e.g. Remote Work Guidelines"
            aria-invalid={Boolean(fieldErrors.title)}
          />
          {fieldErrors.title && <span className="pkh-field-error">{fieldErrors.title}</span>}
        </div>

        <div className="pkh-form-group">
          <label className="pkh-form-label">Category *</label>
          <select 
            name="category"
            value={formData.category}
            onChange={handleChange}
            onBlur={handleBlur}
            className="pkh-form-select"
            aria-invalid={Boolean(fieldErrors.category)}
          >
            {CATEGORIES.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          {fieldErrors.category && <span className="pkh-field-error">{fieldErrors.category}</span>}
        </div>

        <div className="pkh-form-group">
          <label className="pkh-form-label">Short Description</label>
          <input 
            type="text" 
            name="description"
            value={formData.description}
            onChange={handleChange}
            onBlur={handleBlur}
            className="pkh-form-input"
            placeholder="Brief summary of the policy"
            aria-invalid={Boolean(fieldErrors.description)}
          />
          {fieldErrors.description && <span className="pkh-field-error">{fieldErrors.description}</span>}
        </div>

        <div className="pkh-form-group">
          <label className="pkh-form-label">Policy Content *</label>
          <textarea 
            name="content"
            value={formData.content}
            onChange={handleChange}
            onBlur={handleBlur}
            className="pkh-form-textarea"
            placeholder="Write the full policy content here..."
            aria-invalid={Boolean(fieldErrors.content)}
          />
          {fieldErrors.content && <span className="pkh-field-error">{fieldErrors.content}</span>}
        </div>

        <div className="pkh-form-group">
          <label className="pkh-form-label">Status</label>
          <select 
            name="status"
            value={formData.status}
            onChange={handleChange}
            onBlur={handleBlur}
            className="pkh-form-select"
            aria-invalid={Boolean(fieldErrors.status)}
          >
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
          {fieldErrors.status && <span className="pkh-field-error">{fieldErrors.status}</span>}
          <small style={{ color: '#6b7280', display: 'block', marginTop: '0.25rem' }}>
            Only Active policies are visible to employees and managers.
          </small>
        </div>

        <div className="pkh-form-actions">
          <button type="button" className="pkh-btn-secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="submit" className="pkh-btn-primary" disabled={isSubmitting || !isFormValid}>
            {isSubmitting ? 'Saving...' : (policy ? 'Update Policy' : 'Publish Policy')}
          </button>
        </div>
      </form>
    </div>
  );
};

export default PolicyForm;
