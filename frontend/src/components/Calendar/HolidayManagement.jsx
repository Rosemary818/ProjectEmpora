import React, { useState, useEffect, useRef } from 'react';
import { API_BASE_URL } from '../../config/api';

const EMPTY_FIELD_ERRORS = {
  name: '',
  date: '',
  description: ''
};

const formatLocalYMD = (dateInput) => {
  const d = new Date(dateInput);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const HolidayManagement = ({ onBack, user }) => {
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: '', date: '', description: '', _id: null });
  const [fieldErrors, setFieldErrors] = useState(EMPTY_FIELD_ERRORS);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);
  const successTimerRef = useRef(null);

  useEffect(() => {
    fetchHolidays();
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

  const getTodayDateString = () => formatLocalYMD(new Date());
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

  const fetchHolidays = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/holidays`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (data.success) {
        setHolidays(data.data);
      }
    } catch (err) {
      console.error('Failed to fetch holidays', err);
    } finally {
      setLoading(false);
    }
  };

  const validateField = (fieldName, value, currentData = formData, todayStr = getTodayDateString()) => {
    if (fieldName === 'name') {
      const raw = typeof value === 'string' ? value : '';
      if (raw.trim().length === 0) {
        return raw.length > 0
          ? 'Holiday name cannot be empty or contain only spaces'
          : 'Holiday name is required';
      }

      const normalized = raw.trim().replace(/\s+/g, ' ');
      if (!/^[A-Za-z0-9 ,.:;'"()&/!?-]+$/.test(normalized)) {
        return 'Holiday name can only contain letters, numbers, spaces, and standard punctuation';
      }
      if (!/[A-Za-z]/.test(normalized)) {
        return /^\d+$/.test(normalized)
          ? 'Holiday name cannot contain numbers only; it must include at least one letter'
          : 'Holiday name must contain at least one alphabetic character';
      }
      if (!/^[A-Za-z0-9]/.test(normalized) || /[-,:;&/]$/.test(normalized)) {
        return 'Holiday name must start with a letter or number and cannot end with trailing punctuation';
      }
      if (/([.,:;'"()&/!?-])\1+/.test(normalized) || /-\s*-/.test(normalized)) {
        return 'Holiday name cannot contain repeated or consecutive punctuation';
      }
      if (normalized.length < 2) {
        return 'Holiday name must be at least 2 characters';
      }
      if (normalized.length > 100) {
        return 'Holiday name cannot exceed 100 characters';
      }
      if (/([A-Za-z])\1{2,}/i.test(normalized)) {
        return 'Holiday name must contain meaningful text without repeated random characters';
      }

      const words = normalized.split(/[^A-Za-z0-9]+/).filter(Boolean);
      const hasValidWord = words.some(
        (w) =>
          /^[A-Za-z]{2,}$/.test(w) &&
          /[aeiouyAEIOUY]/.test(w) &&
          !/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w)
      );
      if (!hasValidWord) {
        return 'Holiday name must contain at least one valid word with alphabetic characters';
      }

      if (currentData.date && isValidDateInput(currentData.date)) {
        const isDuplicate = holidays.some(
          (h) =>
            (!currentData._id || h._id !== currentData._id) &&
            formatLocalYMD(h.date) === currentData.date &&
            (h.name || '').trim().toLowerCase() === normalized.toLowerCase()
        );
        if (isDuplicate) {
          return 'A holiday with this name already exists on the selected date';
        }
      }
      return '';
    }

    if (fieldName === 'date') {
      if (!value) {
        return 'Holiday date is required';
      }
      if (!isValidDateInput(value)) {
        return 'Please select a valid date';
      }
      if (!currentData._id && value < todayStr) {
        return 'Holiday date cannot be in the past. Please select today or a future date';
      }
      return '';
    }

    if (fieldName === 'description') {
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
      if (normalized.length > 250) {
        return 'Description cannot exceed 250 characters';
      }
      return '';
    }

    return '';
  };

  const validateAllFields = (dataToValidate, todayStr = getTodayDateString()) => ({
    name: validateField('name', dataToValidate.name, dataToValidate, todayStr),
    date: validateField('date', dataToValidate.date, dataToValidate, todayStr),
    description: validateField('description', dataToValidate.description, dataToValidate, todayStr)
  });

  const isFormValid = !Object.values(validateAllFields(formData)).some(Boolean);

  const handleInputChange = (fieldName, rawValue) => {
    let value = rawValue;
    if (fieldName === 'name' && typeof value === 'string') {
      value = value.replace(/\s{2,}/g, ' ');
    }

    const nextFormData = { ...formData, [fieldName]: value };
    setFormData(nextFormData);
    if (error) setError('');

    const currentToday = getTodayDateString();
    const liveErr = validateField(fieldName, value, nextFormData, currentToday);
    setFieldErrors((prev) => {
      const updated = { ...prev, [fieldName]: liveErr };
      if (fieldName === 'date' && (nextFormData.name !== '' || prev.name)) {
        updated.name = validateField('name', nextFormData.name, nextFormData, currentToday);
      }
      return updated;
    });
  };

  const handleFieldBlur = (fieldName) => {
    const currentValue = formData[fieldName];
    let nextValue = currentValue;

    if ((fieldName === 'name' || fieldName === 'description') && typeof currentValue === 'string' && currentValue.trim().length > 0) {
      nextValue = currentValue.trim().replace(/\s+/g, ' ');
      if (nextValue !== currentValue) {
        setFormData((prev) => ({ ...prev, [fieldName]: nextValue }));
      }
    }

    const nextFormData = nextValue !== currentValue ? { ...formData, [fieldName]: nextValue } : formData;
    const blurErr = validateField(fieldName, nextValue, nextFormData, getTodayDateString());
    setFieldErrors((prev) => ({ ...prev, [fieldName]: blurErr }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    const preparedData = {
      ...formData,
      name:
        formData.name.trim().length > 0
          ? formData.name.trim().replace(/\s+/g, ' ')
          : formData.name,
      description:
        formData.description.trim().length > 0
          ? formData.description.trim().replace(/\s+/g, ' ')
          : formData.description
    };

    setFormData(preparedData);
    setError('');

    const currentToday = getTodayDateString();
    const errors = validateAllFields(preparedData, currentToday);
    setFieldErrors(errors);

    if (Object.values(errors).some(Boolean)) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    
    try {
      const url = preparedData._id ? `${API_BASE_URL}/api/holidays/${preparedData._id}` : `${API_BASE_URL}/api/holidays`;
      const method = preparedData._id ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}` 
        },
        body: JSON.stringify({
          name: preparedData.name,
          date: preparedData.date,
          description: preparedData.description
        })
      });

      const data = await res.json();
      
      if (res.ok && data.success) {
        setFormData({ name: '', date: '', description: '', _id: null });
        setFieldErrors(EMPTY_FIELD_ERRORS);
        setShowForm(false);
        showSuccess(data.message || (preparedData._id ? 'Holiday updated successfully' : 'Holiday added successfully'));
        fetchHolidays();
      } else {
        if (data.errors && typeof data.errors === 'object') {
          setFieldErrors((prev) => ({
            ...prev,
            name: data.errors.name || prev.name,
            date: data.errors.date || prev.date,
            description: data.errors.description || prev.description
          }));
          if (Object.keys(data.errors).length === 0) {
            setError(data.error || data.message || 'Failed to save holiday');
          }
        } else {
          setError(data.error || data.message || 'Failed to save holiday');
        }
      }
    } catch (err) {
      setError('Network error');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this holiday?')) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/holidays/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      if (res.ok) {
        fetchHolidays();
      }
    } catch (err) {
      console.error('Failed to delete holiday', err);
    }
  };

  const handleEdit = (holiday) => {
    setFormData({
      _id: holiday._id,
      name: holiday.name,
      date: formatLocalYMD(holiday.date),
      description: holiday.description || ''
    });
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setError('');
    setShowForm(true);
  };

  const handleOpenAddForm = () => {
    setShowForm(true);
    setFormData({ name: '', date: '', description: '', _id: null });
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setError('');
    setSuccessMessage('');
  };

  const handleCancelForm = () => {
    setShowForm(false);
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setError('');
  };

  return (
    <div className="emp-calendar-container">
      <div className="emp-calendar-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button className="emp-calendar-btn" onClick={onBack}>
            <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none"><polyline points="15 18 9 12 15 6"></polyline></svg>
            Back to Calendar
          </button>
          <h2>Manage Company Holidays</h2>
        </div>
        <button className="emp-calendar-btn primary" onClick={handleOpenAddForm}>
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          Add Holiday
        </button>
      </div>

      {successMessage && (
        <div style={{ background: '#f0fdf4', color: '#16a34a', padding: '0.75rem 1rem', borderRadius: '6px', border: '1px solid #bbf7d0', fontSize: '0.875rem' }}>
          {successMessage}
        </div>
      )}

      {showForm && (
        <div style={{ background: '#f8fafc', padding: '1.5rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <h3 style={{ marginTop: 0, marginBottom: '1rem', color: '#1e293b' }}>{formData._id ? 'Edit Holiday' : 'Add New Holiday'}</h3>
          {error && <div style={{ color: '#dc2626', marginBottom: '1rem', fontSize: '0.875rem' }}>{error}</div>}
          
          <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 500, color: '#475569', marginBottom: '0.5rem' }}>Holiday Name</label>
                <input 
                  type="text" 
                  value={formData.name}
                  onChange={e => handleInputChange('name', e.target.value)}
                  onBlur={() => handleFieldBlur('name')}
                  aria-invalid={Boolean(fieldErrors.name)}
                  style={{ width: '100%', padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '6px' }}
                />
                {fieldErrors.name && (
                  <span style={{ display: 'block', color: '#dc2626', fontSize: '0.75rem', marginTop: '0.25rem' }}>{fieldErrors.name}</span>
                )}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 500, color: '#475569', marginBottom: '0.5rem' }}>Date</label>
                <input 
                  type="date" 
                  value={formData.date}
                  min={formData._id ? undefined : todayDateStr}
                  onChange={e => handleInputChange('date', e.target.value)}
                  onBlur={() => handleFieldBlur('date')}
                  aria-invalid={Boolean(fieldErrors.date)}
                  style={{ width: '100%', padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '6px' }}
                />
                {fieldErrors.date && (
                  <span style={{ display: 'block', color: '#dc2626', fontSize: '0.75rem', marginTop: '0.25rem' }}>{fieldErrors.date}</span>
                )}
              </div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 500, color: '#475569', marginBottom: '0.5rem' }}>Description (Optional)</label>
              <textarea 
                value={formData.description}
                onChange={e => handleInputChange('description', e.target.value)}
                onBlur={() => handleFieldBlur('description')}
                aria-invalid={Boolean(fieldErrors.description)}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '6px', minHeight: '80px' }}
              />
              {fieldErrors.description && (
                <span style={{ display: 'block', color: '#dc2626', fontSize: '0.75rem', marginTop: '0.25rem' }}>{fieldErrors.description}</span>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1rem' }}>
              <button type="button" className="emp-calendar-btn" onClick={handleCancelForm}>Cancel</button>
              <button type="submit" className="emp-calendar-btn primary" disabled={isSubmitting || !isFormValid}>
                {isSubmitting ? 'Saving...' : 'Save Holiday'}
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Loading holidays...</div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', marginTop: '1rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: 600 }}>Holiday Name</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: 600 }}>Date</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: 600 }}>Description</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: 600, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {holidays.length === 0 ? (
                <tr>
                  <td colSpan="4" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>No holidays added yet.</td>
                </tr>
              ) : (
                holidays.map(holiday => (
                  <tr key={holiday._id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '1rem', fontWeight: 500, color: '#0f172a' }}>{holiday.name}</td>
                    <td style={{ padding: '1rem', color: '#475569' }}>{new Date(holiday.date).toLocaleDateString()}</td>
                    <td style={{ padding: '1rem', color: '#475569' }}>{holiday.description || '-'}</td>
                    <td style={{ padding: '1rem', textAlign: 'right' }}>
                      <button onClick={() => handleEdit(holiday)} style={{ background: 'none', border: 'none', color: '#3b82f6', cursor: 'pointer', marginRight: '1rem', fontWeight: 500 }}>Edit</button>
                      <button onClick={() => handleDelete(holiday._id)} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', fontWeight: 500 }}>Delete</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default HolidayManagement;
