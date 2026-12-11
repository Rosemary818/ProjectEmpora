import React, { useState, useEffect, useRef } from 'react';
import { announcementService } from '../../utils/announcementService';
import './AnnouncementManagement.css';

const ALLOWED_CATEGORIES = [
  'General',
  'HR',
  'Policy',
  'Leave',
  'Attendance',
  'Payroll',
  'Events',
  'Important',
  'Other'
];

const ALLOWED_PRIORITIES = ['Normal', 'Important', 'Urgent'];

const ALLOWED_TARGET_AUDIENCES = [
  'All Employees',
  'Employees',
  'Managers',
  'HR Admins'
];

const INITIAL_FORM_DATA = {
  title: '',
  summary: '',
  content: '',
  category: 'General',
  priority: 'Normal',
  targetAudience: 'All Employees',
  expiresAt: ''
};

const EMPTY_FIELD_ERRORS = {
  title: '',
  summary: '',
  content: '',
  category: '',
  priority: '',
  targetAudience: '',
  expiresAt: ''
};

const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const hasMeaningfulAnnouncementWords = (text) => {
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

const normalizeContentText = (value) =>
  value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/\s{2,}/g, ' '))
    .join('\n')
    .trim()
    .replace(/\n{3,}/g, '\n\n');

const validateAnnouncementField = (fieldName, value) => {
  if (fieldName === 'title') {
    const raw = typeof value === 'string' ? value : '';
    if (raw.trim().length === 0) {
      return raw.length > 0
        ? 'Title cannot be empty or contain only spaces'
        : 'Title is required';
    }
    const normalized = raw.trim().replace(/\s+/g, ' ');
    if (!/^[A-Za-z0-9 ,.:;'"()&/!?-]+$/.test(normalized)) {
      return 'Title can only contain letters, numbers, spaces, and standard punctuation';
    }
    if (!/[A-Za-z]/.test(normalized)) {
      return /^\d+$/.test(normalized)
        ? 'Title cannot contain numbers only; it must include at least one letter'
        : 'Title must contain at least one alphabetic character';
    }
    if (!/^[A-Za-z0-9]/.test(normalized) || /[-,:;&/]$/.test(normalized)) {
      return 'Title must start with a letter or number and cannot end with trailing punctuation';
    }
    if (/([.,:;'"()&/!?-])\1+/.test(normalized) || /-\s*-/.test(normalized)) {
      return 'Title cannot contain repeated or consecutive punctuation';
    }
    if (hasRepeatedMeaninglessLetters(normalized)) {
      return 'Title must contain meaningful text without repeated random characters';
    }
    if (!hasMeaningfulAnnouncementWords(normalized)) {
      return 'Title must contain meaningful text';
    }
    if (normalized.length < 3) {
      return 'Title must be at least 3 characters';
    }
    if (normalized.length > 100) {
      return 'Title cannot exceed 100 characters';
    }
    return '';
  }

  if (fieldName === 'summary') {
    const raw = typeof value === 'string' ? value : '';
    if (raw.trim().length === 0) {
      return raw.length > 0
        ? 'Summary cannot be empty or contain only spaces'
        : 'Summary is required';
    }
    const normalized = raw.trim().replace(/\s+/g, ' ');
    if (!/[A-Za-z]/.test(normalized)) {
      if (/^-\d+(\.\d+)?$/.test(normalized)) {
        return 'Summary cannot be a negative number; it must contain meaningful text';
      }
      if (/^\d+(\.\d+)?$/.test(normalized)) {
        return 'Summary cannot contain numbers only; it must include meaningful text';
      }
      if (!/[A-Za-z0-9]/.test(normalized)) {
        return 'Summary cannot contain special characters alone; it must include meaningful text';
      }
      return 'Summary must contain at least one alphabetic character';
    }
    if (/^-[^\s]/.test(normalized) || !/^[A-Za-z0-9"'(-]/.test(normalized)) {
      return 'Summary must begin with valid text';
    }
    if (/([.,:;'"()&/!?%@#*_-])\1{2,}/.test(normalized) || /-\s*-/.test(normalized)) {
      return 'Summary cannot contain repeated meaningless punctuation';
    }
    if (hasRepeatedMeaninglessLetters(normalized)) {
      return 'Summary must contain meaningful text without repeated random characters';
    }
    if (!hasMeaningfulAnnouncementWords(normalized)) {
      return 'Summary must contain meaningful text';
    }
    if (normalized.length < 5) {
      return 'Summary must be at least 5 characters';
    }
    if (normalized.length > 250) {
      return 'Summary cannot exceed 250 characters';
    }
    return '';
  }

  if (fieldName === 'content') {
    const raw = typeof value === 'string' ? value : '';
    if (raw.trim().length === 0) {
      return raw.length > 0
        ? 'Content cannot be empty or contain only spaces'
        : 'Content is required';
    }
    const normalized = normalizeContentText(raw);
    if (!/[A-Za-z]/.test(normalized)) {
      if (/^-?\d+(\.\d+)?$/.test(normalized)) {
        return 'Content cannot contain numbers only; it must include meaningful text';
      }
      if (!/[A-Za-z0-9]/.test(normalized)) {
        return 'Content cannot contain special characters alone; it must include meaningful text';
      }
      return 'Content must contain at least one alphabetic character';
    }
    if (
      /^-[^\s]/.test(normalized) ||
      !/^[A-Za-z0-9"'(*•[-]/u.test(normalized) ||
      (normalized.startsWith('-') && !/^-\s+[A-Za-z0-9]/.test(normalized))
    ) {
      return 'Content must begin with meaningful announcement text';
    }
    if (/([A-Za-z])\1{3,}/i.test(normalized)) {
      return 'Content must contain meaningful text without repeated random characters';
    }
    if (!hasMeaningfulAnnouncementWords(normalized)) {
      return 'Content must contain meaningful announcement text';
    }
    if (normalized.length < 10) {
      return 'Content must be at least 10 characters';
    }
    if (normalized.length > 10000) {
      return 'Content cannot exceed 10,000 characters';
    }
    return '';
  }

  if (fieldName === 'category') {
    if (!value || !ALLOWED_CATEGORIES.includes(value)) {
      return 'Please select a valid category';
    }
    return '';
  }

  if (fieldName === 'priority') {
    if (!value || !ALLOWED_PRIORITIES.includes(value)) {
      return 'Please select a valid priority';
    }
    return '';
  }

  if (fieldName === 'targetAudience') {
    if (!value || !ALLOWED_TARGET_AUDIENCES.includes(value)) {
      return 'Please select a valid target audience';
    }
    return '';
  }

  if (fieldName === 'expiresAt') {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) {
      return '';
    }
    const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!ymdMatch) {
      return 'Please enter a valid expiry date';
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
      return 'Please enter a valid expiry date';
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (parsed.getTime() < today.getTime()) {
      return 'Expiry date cannot be in the past';
    }
    return '';
  }

  return '';
};

const validateAllAnnouncementFields = (data) => ({
  title: validateAnnouncementField('title', data.title),
  summary: validateAnnouncementField('summary', data.summary),
  content: validateAnnouncementField('content', data.content),
  category: validateAnnouncementField('category', data.category),
  priority: validateAnnouncementField('priority', data.priority),
  targetAudience: validateAnnouncementField('targetAudience', data.targetAudience),
  expiresAt: validateAnnouncementField('expiresAt', data.expiresAt)
});

const AnnouncementManagement = ({ user, viewType }) => {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState('');
  const [formError, setFormError] = useState('');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);
  const [fieldErrors, setFieldErrors] = useState(EMPTY_FIELD_ERRORS);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittingStatus, setSubmittingStatus] = useState('');

  const isSubmittingRef = useRef(false);
  const successTimerRef = useRef(null);

  const isEditor = viewType === 'HRAdmin' || viewType === 'SuperAdmin';

  useEffect(() => {
    fetchAnnouncements();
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

  const fetchAnnouncements = async () => {
    setLoading(true);
    try {
      const res = await announcementService.getAnnouncements();
      if (res.success) {
        setAnnouncements(res.data);
      } else {
        setError(res.message);
      }
    } catch (err) {
      setError('Failed to load announcements');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = () => {
    setFormData(INITIAL_FORM_DATA);
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setFormError('');
    setShowModal(true);
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    setShowModal(false);
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setFormError('');
  };

  const handleInputChange = (e) => {
    const { name } = e.target;
    let { value } = e.target;

    if (name === 'title' || name === 'summary') {
      value = value.replace(/ {2,}/g, ' ');
    }

    setFormData((prev) => ({ ...prev, [name]: value }));
    setFormError('');

    const nextError = validateAnnouncementField(name, value);
    setFieldErrors((prev) => ({ ...prev, [name]: nextError }));
  };

  const handleFieldBlur = (e) => {
    const { name } = e.target;
    let value = formData[name];

    if (name === 'title' || name === 'summary') {
      value = (typeof value === 'string' ? value : '').trim().replace(/\s+/g, ' ');
      setFormData((prev) => ({ ...prev, [name]: value }));
    } else if (name === 'content') {
      value = normalizeContentText(typeof value === 'string' ? value : '');
      setFormData((prev) => ({ ...prev, [name]: value }));
    }

    const nextError = validateAnnouncementField(name, value);
    setFieldErrors((prev) => ({ ...prev, [name]: nextError }));
  };

  const isFormValid = Object.values(validateAllAnnouncementFields(formData)).every((err) => !err);

  const submitAnnouncement = async (targetStatus) => {
    if (isSubmittingRef.current || isSubmitting) return;

    const normalizedPayload = {
      title: formData.title.trim().replace(/\s+/g, ' '),
      summary: formData.summary.trim().replace(/\s+/g, ' '),
      content: normalizeContentText(formData.content),
      category: formData.category,
      priority: formData.priority,
      targetAudience: formData.targetAudience,
      expiresAt: formData.expiresAt ? formData.expiresAt.trim() : '',
      status: targetStatus
    };

    const nextErrors = validateAllAnnouncementFields(normalizedPayload);
    setFieldErrors(nextErrors);

    if (Object.values(nextErrors).some(Boolean)) {
      setFormError('Please fix the highlighted validation errors before continuing.');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmittingStatus(targetStatus);
    setFormError('');

    try {
      const res = await announcementService.createAnnouncement(normalizedPayload);
      if (res.success) {
        setShowModal(false);
        setFormData(INITIAL_FORM_DATA);
        setFieldErrors(EMPTY_FIELD_ERRORS);
        showSuccess(
          res.message ||
            (targetStatus === 'Published'
              ? 'Announcement published successfully'
              : 'Announcement saved as draft')
        );
        fetchAnnouncements();
      } else {
        if (res.errors && typeof res.errors === 'object') {
          setFieldErrors((prev) => ({ ...prev, ...res.errors }));
        }
        setFormError(res.message || 'Unable to save announcement');
      }
    } catch {
      setFormError(
        targetStatus === 'Published'
          ? 'Error publishing announcement'
          : 'Error saving draft announcement'
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setSubmittingStatus('');
    }
  };

  const handleCreateDraft = (e) => {
    e.preventDefault();
    submitAnnouncement('Draft');
  };

  const handleCreateAndPublish = (e) => {
    e.preventDefault();
    submitAnnouncement('Published');
  };

  const handlePublish = async (id) => {
    try {
      const res = await announcementService.publishAnnouncement(id);
      if (res.success) {
        fetchAnnouncements();
      }
    } catch (err) {
      alert('Error publishing announcement');
    }
  };

  const handleArchive = async (id) => {
    if (!window.confirm('Are you sure you want to archive this announcement?')) return;
    try {
      const res = await announcementService.archiveAnnouncement(id);
      if (res.success) {
        fetchAnnouncements();
      }
    } catch (err) {
      alert('Error archiving announcement');
    }
  };
  
  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to permanently delete this announcement?')) return;
    try {
      const res = await announcementService.deleteAnnouncement(id);
      if (res.success) {
        fetchAnnouncements();
      }
    } catch (err) {
      alert('Error deleting announcement');
    }
  };

  // Filter processing
  const filteredAnnouncements = announcements.filter(ann => {
    const matchesSearch = ann.title.toLowerCase().includes(searchTerm.toLowerCase()) || ann.summary.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = categoryFilter ? ann.category === categoryFilter : true;
    const matchesPriority = priorityFilter ? ann.priority === priorityFilter : true;
    return matchesSearch && matchesCategory && matchesPriority;
  });

  return (
    <div className="ann-management">
      <div className="ann-header">
        <h2>{isEditor ? 'Manage Announcements' : 'Company Announcements'}</h2>
        {isEditor && (
          <button className="ann-btn-primary" onClick={handleOpenModal}>
            Create Announcement
          </button>
        )}
      </div>

      {successMessage && (
        <div className="ann-success-banner" role="status">
          {successMessage}
        </div>
      )}

      <div className="ann-filters">
        <input 
          type="text" 
          placeholder="Search announcements..." 
          className="ann-search-input"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <select 
          className="ann-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="">All Categories</option>
          <option value="General">General</option>
          <option value="HR">HR</option>
          <option value="Policy">Policy</option>
          <option value="Leave">Leave</option>
          <option value="Events">Events</option>
          <option value="Important">Important</option>
        </select>
        <select 
          className="ann-select"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="">All Priorities</option>
          <option value="Normal">Normal</option>
          <option value="Important">Important</option>
          <option value="Urgent">Urgent</option>
        </select>
      </div>

      <div className="ann-body">
        {loading ? (
          <div className="ann-loading">Loading announcements...</div>
        ) : error ? (
          <div className="ann-error">{error}</div>
        ) : filteredAnnouncements.length === 0 ? (
          <div className="ann-empty">No announcements found.</div>
        ) : (
          <div className="ann-list">
            {filteredAnnouncements.map(ann => (
              <div key={ann._id} className={`ann-card priority-${ann.priority.toLowerCase()}`}>
                <div className="ann-card-header">
                  <div className="ann-card-title-group">
                    <span className="ann-badge-category">{ann.category}</span>
                    {ann.priority !== 'Normal' && (
                      <span className={`ann-badge-priority ${ann.priority.toLowerCase()}`}>{ann.priority}</span>
                    )}
                    {isEditor && <span className={`ann-badge-status ${ann.status.toLowerCase()}`}>{ann.status}</span>}
                  </div>
                  <div className="ann-card-date">
                    {ann.publishedAt ? new Date(ann.publishedAt).toLocaleDateString() : 'Draft'}
                  </div>
                </div>
                
                <h3 className="ann-card-title">{ann.title}</h3>
                <p className="ann-card-summary">{ann.summary}</p>
                
                <div className="ann-card-content">
                  {ann.content}
                </div>
                
                <div className="ann-card-footer">
                  <span className="ann-author">
                    Published by: {ann.publishedBy?.firstName} {ann.publishedBy?.lastName}
                  </span>
                  
                  {isEditor && (
                    <div className="ann-actions">
                      {ann.status === 'Draft' && (
                        <button className="ann-btn-text text-success" onClick={() => handlePublish(ann._id)}>Publish</button>
                      )}
                      {ann.status === 'Published' && (
                        <button className="ann-btn-text text-warning" onClick={() => handleArchive(ann._id)}>Archive</button>
                      )}
                      <button className="ann-btn-text text-danger" onClick={() => handleDelete(ann._id)}>Delete</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showModal && isEditor && (
        <div className="ann-modal-overlay">
          <div className="ann-modal">
            <div className="ann-modal-header">
              <h3>Create Announcement</h3>
              <button
                type="button"
                className="ann-close-btn"
                onClick={handleCloseModal}
                disabled={isSubmitting}
              >
                &times;
              </button>
            </div>
            <div className="ann-modal-body">
              {formError && (
                <div className="ann-form-error" role="alert">
                  {formError}
                </div>
              )}
              <form noValidate onSubmit={(e) => e.preventDefault()}>
                <div className="ann-form-group">
                  <label>Title *</label>
                  <input
                    type="text"
                    name="title"
                    value={formData.title}
                    onChange={handleInputChange}
                    onBlur={handleFieldBlur}
                    maxLength={100}
                    className={fieldErrors.title ? 'ann-input-error' : ''}
                    required
                  />
                  {fieldErrors.title && (
                    <span className="ann-field-error">{fieldErrors.title}</span>
                  )}
                </div>
                
                <div className="ann-form-group">
                  <label>Summary *</label>
                  <input
                    type="text"
                    name="summary"
                    value={formData.summary}
                    onChange={handleInputChange}
                    onBlur={handleFieldBlur}
                    maxLength={250}
                    className={fieldErrors.summary ? 'ann-input-error' : ''}
                    required
                  />
                  {fieldErrors.summary && (
                    <span className="ann-field-error">{fieldErrors.summary}</span>
                  )}
                </div>
                
                <div className="ann-form-group">
                  <label>Content *</label>
                  <textarea
                    name="content"
                    value={formData.content}
                    onChange={handleInputChange}
                    onBlur={handleFieldBlur}
                    rows="4"
                    maxLength={10000}
                    className={fieldErrors.content ? 'ann-input-error' : ''}
                    required
                  ></textarea>
                  {fieldErrors.content && (
                    <span className="ann-field-error">{fieldErrors.content}</span>
                  )}
                </div>
                
                <div className="ann-form-row">
                  <div className="ann-form-group">
                    <label>Category *</label>
                    <select
                      name="category"
                      value={formData.category}
                      onChange={handleInputChange}
                      onBlur={handleFieldBlur}
                      className={fieldErrors.category ? 'ann-input-error' : ''}
                    >
                      <option value="General">General</option>
                      <option value="HR">HR</option>
                      <option value="Policy">Policy</option>
                      <option value="Leave">Leave</option>
                      <option value="Attendance">Attendance</option>
                      <option value="Payroll">Payroll</option>
                      <option value="Events">Events</option>
                      <option value="Important">Important</option>
                      <option value="Other">Other</option>
                    </select>
                    {fieldErrors.category && (
                      <span className="ann-field-error">{fieldErrors.category}</span>
                    )}
                  </div>
                  
                  <div className="ann-form-group">
                    <label>Priority *</label>
                    <select
                      name="priority"
                      value={formData.priority}
                      onChange={handleInputChange}
                      onBlur={handleFieldBlur}
                      className={fieldErrors.priority ? 'ann-input-error' : ''}
                    >
                      <option value="Normal">Normal</option>
                      <option value="Important">Important</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                    {fieldErrors.priority && (
                      <span className="ann-field-error">{fieldErrors.priority}</span>
                    )}
                  </div>
                </div>
                
                <div className="ann-form-row">
                  <div className="ann-form-group">
                    <label>Target Audience *</label>
                    <select
                      name="targetAudience"
                      value={formData.targetAudience}
                      onChange={handleInputChange}
                      onBlur={handleFieldBlur}
                      className={fieldErrors.targetAudience ? 'ann-input-error' : ''}
                    >
                      <option value="All Employees">All Employees</option>
                      <option value="Employees">Employees Only</option>
                      <option value="Managers">Managers Only</option>
                      <option value="HR Admins">HR Admins Only</option>
                    </select>
                    {fieldErrors.targetAudience && (
                      <span className="ann-field-error">{fieldErrors.targetAudience}</span>
                    )}
                  </div>
                  
                  <div className="ann-form-group">
                    <label>Expiry Date (Optional)</label>
                    <input
                      type="date"
                      name="expiresAt"
                      value={formData.expiresAt}
                      min={getTodayDateString()}
                      onChange={handleInputChange}
                      onBlur={handleFieldBlur}
                      className={fieldErrors.expiresAt ? 'ann-input-error' : ''}
                    />
                    {fieldErrors.expiresAt && (
                      <span className="ann-field-error">{fieldErrors.expiresAt}</span>
                    )}
                  </div>
                </div>
                
              </form>
            </div>
            <div className="ann-modal-footer">
              <button
                type="button"
                className="ann-btn-secondary"
                onClick={handleCloseModal}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ann-btn-primary outline"
                onClick={handleCreateDraft}
                disabled={isSubmitting || !isFormValid}
              >
                {isSubmitting && submittingStatus === 'Draft' ? 'Saving...' : 'Save as Draft'}
              </button>
              <button
                type="button"
                className="ann-btn-primary"
                onClick={handleCreateAndPublish}
                disabled={isSubmitting || !isFormValid}
              >
                {isSubmitting && submittingStatus === 'Published' ? 'Publishing...' : 'Publish Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AnnouncementManagement;
