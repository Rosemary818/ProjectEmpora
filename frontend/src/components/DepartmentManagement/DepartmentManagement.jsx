import React, { useState, useEffect, useRef } from 'react';
import './DepartmentManagement.css';
import { API_BASE_URL } from '../../config/api';

const EMPTY_FIELD_ERRORS = {
  departmentName: '',
  departmentCode: '',
  description: '',
  managerId: ''
};

const DepartmentManagement = () => {
  const [departments, setDepartments] = useState([]);
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [fieldErrors, setFieldErrors] = useState(EMPTY_FIELD_ERRORS);
  const [submitError, setSubmitError] = useState('');

  const [selectedDept, setSelectedDept] = useState(null);
  const [deptDetails, setDeptDetails] = useState(null);

  const isSubmittingRef = useRef(false);
  const successTimerRef = useRef(null);

  const [formData, setFormData] = useState({
    departmentName: '',
    departmentCode: '',
    description: '',
    managerId: '',
    status: 'Active'
  });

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

  const fetchData = async (showLoader = true) => {
    try {
      if (showLoader) setLoading(true);
      const headers = { Authorization: `Bearer ${localStorage.getItem('accessToken')}` };

      const [deptRes, usersRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/departments`, { headers }),
        fetch(`${API_BASE_URL}/api/admin/employees`, { headers })
      ]);

      const deptData = await deptRes.json();
      const usersData = await usersRes.json();

      if (deptRes.ok) {
        setDepartments(deptData.data);
        setError('');
      } else {
        setError(deptData.message || 'Failed to fetch departments');
      }

      if (usersRes.ok) {
        const allManagers = usersData.data.filter(u => u.role === 'Manager' && u.status === 'Active');
        setManagers(allManagers);
      }

    } catch (err) {
      setError('Network error');
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  const validateField = (name, value) => {
    if (name === 'departmentName') {
      const raw = typeof value === 'string' ? value : '';
      const trimmed = raw.trim();

      if (!trimmed) {
        return raw.length > 0
          ? 'Department name cannot be empty or contain only spaces'
          : 'Department name is required';
      }
      if (/\s{2,}/.test(trimmed)) {
        return 'Department name cannot contain multiple consecutive spaces';
      }
      if (!/^[A-Za-z0-9 &-]+$/.test(trimmed)) {
        return 'Department name can only contain letters, numbers, spaces, hyphens, and ampersands';
      }
      if (!/[A-Za-z]/.test(trimmed)) {
        return /^\d+$/.test(trimmed)
          ? 'Department name cannot contain numbers only; it must include at least one letter'
          : 'Department name must contain at least one alphabetic character';
      }
      if (/^[-&]|[-&]$/.test(trimmed) || /[-&]\s*[-&]/.test(trimmed)) {
        return 'Hyphens and ampersands must be placed appropriately within the department name';
      }
      if (trimmed.length < 2) {
        return 'Department name must be at least 2 characters';
      }
      if (trimmed.length > 50) {
        return 'Department name cannot exceed 50 characters';
      }

      const isDuplicate = departments.some(
        (d) =>
          (!editMode || d._id !== selectedDept?._id) &&
          (d.departmentName || '').trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (isDuplicate) {
        return 'Department name already exists';
      }
      return '';
    }

    if (name === 'departmentCode') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') {
        return '';
      }
      if (editMode && selectedDept && raw === (selectedDept.departmentCode || '')) {
        return '';
      }
      if (!/^[A-Z0-9-]+$/.test(raw)) {
        if (/\s/.test(raw)) {
          return 'Department code cannot contain spaces';
        }
        if (/[a-z]/.test(raw)) {
          return 'Department code must use uppercase letters, numbers, and hyphens only';
        }
        return 'Department code can only contain uppercase letters, numbers, and hyphens';
      }
      if (raw.length < 2) {
        return 'Department code must be at least 2 characters';
      }
      if (raw.length > 15) {
        return 'Department code cannot exceed 15 characters';
      }

      const isDuplicate = departments.some(
        (d) =>
          (!editMode || d._id !== selectedDept?._id) &&
          (d.departmentCode || '').toUpperCase() === raw.toUpperCase()
      );
      if (isDuplicate) {
        return 'Department code already exists';
      }
      return '';
    }

    if (name === 'description') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') {
        return '';
      }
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

    if (name === 'managerId') {
      if (!value) {
        return '';
      }
      if (editMode && selectedDept?.managerId?._id === value) {
        return '';
      }
      const isValidManager = managers.some(
        (m) => m._id === value && m.role === 'Manager' && m.status === 'Active'
      );
      if (!isValidManager) {
        return 'Please select a valid active Manager account';
      }
      return '';
    }

    return '';
  };

  const validateAllFields = (dataToValidate) => {
    return {
      departmentName: validateField('departmentName', dataToValidate.departmentName),
      departmentCode: validateField('departmentCode', dataToValidate.departmentCode),
      description: validateField('description', dataToValidate.description),
      managerId: validateField('managerId', dataToValidate.managerId)
    };
  };

  const isFormValid = !Object.values(validateAllFields(formData)).some(Boolean);

  const handleInputChange = (e) => {
    const { name } = e.target;
    let { value } = e.target;

    if (name === 'departmentName') {
      value = value.replace(/\s{2,}/g, ' ');
    }

    setFormData((prev) => ({ ...prev, [name]: value }));
    if (submitError) setSubmitError('');

    if (name in EMPTY_FIELD_ERRORS) {
      const liveError = validateField(name, value);
      setFieldErrors((prev) => ({ ...prev, [name]: liveError }));
    }
  };

  const handleFieldBlur = (e) => {
    const { name, value } = e.target;
    let nextValue = value;

    if (name === 'departmentName' && value.trim().length > 0) {
      nextValue = value.trim().replace(/\s{2,}/g, ' ');
      if (nextValue !== value) {
        setFormData((prev) => ({ ...prev, departmentName: nextValue }));
      }
    } else if (name === 'description' && value.trim().length > 0) {
      nextValue = value.trim().replace(/\s+/g, ' ');
      if (nextValue !== value) {
        setFormData((prev) => ({ ...prev, description: nextValue }));
      }
    }

    if (name in EMPTY_FIELD_ERRORS) {
      const blurError = validateField(name, nextValue);
      setFieldErrors((prev) => ({ ...prev, [name]: blurError }));
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setSubmitError('');
  };

  const openCreateModal = () => {
    setEditMode(false);
    setSelectedDept(null);
    setFormData({
      departmentName: '',
      departmentCode: '',
      description: '',
      managerId: '',
      status: 'Active'
    });
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setSubmitError('');
    setSuccessMessage('');
    setIsModalOpen(true);
  };

  const openEditModal = (dept) => {
    setEditMode(true);
    setSelectedDept(dept);
    setFormData({
      departmentName: dept.departmentName,
      departmentCode: dept.departmentCode || '',
      description: dept.description || '',
      managerId: dept.managerId ? dept.managerId._id : '',
      status: dept.status
    });
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setSubmitError('');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    const preparedData = {
      ...formData,
      departmentName:
        formData.departmentName.trim().length > 0
          ? formData.departmentName.trim().replace(/\s{2,}/g, ' ')
          : formData.departmentName,
      description:
        formData.description.trim().length > 0
          ? formData.description.trim().replace(/\s+/g, ' ')
          : formData.description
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
      const url = editMode
        ? `${API_BASE_URL}/api/departments/${selectedDept._id}`
        : `${API_BASE_URL}/api/departments`;

      const method = editMode ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(preparedData)
      });

      const data = await res.json();
      if (res.ok) {
        closeModal();
        showSuccess(
          data.message ||
          (editMode ? 'Department updated successfully' : 'Department created successfully')
        );
        fetchData(false);
      } else {
        if (data.errors && typeof data.errors === 'object') {
          setFieldErrors((prev) => ({
            ...prev,
            departmentName: data.errors.departmentName || prev.departmentName,
            departmentCode: data.errors.departmentCode || prev.departmentCode,
            description: data.errors.description || prev.description,
            managerId: data.errors.managerId || prev.managerId
          }));
          if (data.errors.status || Object.keys(data.errors).length === 0) {
            setSubmitError(
              data.message || data.error || `Failed to ${editMode ? 'update' : 'create'} department`
            );
          }
        } else {
          setSubmitError(
            data.message || data.error || `Failed to ${editMode ? 'update' : 'create'} department`
          );
        }
      }
    } catch (err) {
      setSubmitError('Network error. Please try again.');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const toggleStatus = async (dept) => {
    const newStatus = dept.status === 'Active' ? 'Inactive' : 'Active';
    const action = newStatus === 'Active' ? 'activate' : 'deactivate';

    if (!window.confirm(`Are you sure you want to ${action} the ${dept.departmentName} department?`)) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/departments/${dept._id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify({ status: newStatus })
      });

      if (res.ok) {
        fetchData();
      } else {
        const data = await res.json();
        alert(data.message || 'Failed to update status');
      }
    } catch (err) {
      alert('Network error');
    }
  };

  const handleViewDetails = async (id) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/departments/${id}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (res.ok) {
        setDeptDetails(data.data);
        setIsDetailsModalOpen(true);
      } else {
        alert(data.message || 'Failed to load details');
      }
    } catch (err) {
      alert('Network error');
    }
  };

  if (loading) return <div className="hrdept-loading">Loading departments...</div>;

  return (
    <div className="hrdept-container">
      <div className="hrdept-header">
        <div>
          <h2>Department Management</h2>
          <p className="hrdept-subtitle">Manage company departments and their heads</p>
        </div>
        <button className="hrdept-btn-primary" onClick={openCreateModal}>
          + Add Department
        </button>
      </div>

      {error && <div className="hrdept-alert-danger">{error}</div>}
      {successMessage && <div className="hrdept-alert-success">{successMessage}</div>}

      <div className="hrdept-card">
        <div className="hrdept-table-wrapper">
          <table className="hrdept-table">
            <thead>
              <tr>
                <th>Department</th>
                <th>Department Head</th>
                <th>Employees</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {departments.map(dept => (
                <tr key={dept._id}>
                  <td>
                    <div className="hrdept-name">{dept.departmentName}</div>
                    <div className="hrdept-code">Code: {dept.departmentCode || 'N/A'}</div>
                    {dept.description && <div className="hrdept-desc" title={dept.description}>{dept.description}</div>}
                  </td>
                  <td>
                    {dept.managerId ? (
                      <div className="hrdept-manager-info">
                        <div className="hrdept-avatar">
                          {dept.managerId.profileImage ? (
                            <img src={dept.managerId.profileImage} alt="" />
                          ) : (
                            <span>{dept.managerId.firstName[0]}{dept.managerId.lastName[0]}</span>
                          )}
                        </div>
                        <span>{dept.managerId.firstName} {dept.managerId.lastName}</span>
                      </div>
                    ) : (
                      <span style={{ color: '#6b7280' }}>Unassigned</span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: '500' }}>{dept.employeeCount || 0}</div>
                  </td>
                  <td>
                    <span className={`hrdept-status ${dept.status === 'Active' ? 'hrdept-status-active' : 'hrdept-status-inactive'}`}>
                      {dept.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button className="hrdept-btn-small" onClick={() => handleViewDetails(dept._id)}>View</button>
                      <button className="hrdept-btn-small" onClick={() => openEditModal(dept)}>Edit</button>
                      <button
                        className={`hrdept-btn-small ${dept.status === 'Active' ? 'hrdept-btn-danger' : 'hrdept-btn-success'}`}
                        onClick={() => toggleStatus(dept)}
                      >
                        {dept.status === 'Active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {departments.length === 0 && (
                <tr>
                  <td colSpan="5" className="hrdept-empty">No departments found. Create one to get started.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="hrdept-modal-overlay">
          <div className="hrdept-modal">
            <div className="hrdept-modal-header">
              <h3>{editMode ? 'Edit Department' : 'Create New Department'}</h3>
              <button type="button" className="hrdept-modal-close" onClick={closeModal}>&times;</button>
            </div>
            <form onSubmit={handleSubmit} className="hrdept-modal-body" noValidate>
              {submitError && (
                <div className="hrdept-alert-danger">
                  {submitError}
                </div>
              )}

              <div className="hrdept-form-group">
                <label>Department Name *</label>
                <input
                  type="text"
                  name="departmentName"
                  value={formData.departmentName}
                  onChange={handleInputChange}
                  onBlur={handleFieldBlur}
                  aria-invalid={Boolean(fieldErrors.departmentName)}
                />
                {fieldErrors.departmentName && (
                  <span className="hrdept-field-error">{fieldErrors.departmentName}</span>
                )}
              </div>

              <div className="hrdept-form-group">
                <label>Department Code (Leave empty to auto-generate)</label>
                <input
                  type="text"
                  name="departmentCode"
                  value={formData.departmentCode}
                  onChange={handleInputChange}
                  onBlur={handleFieldBlur}
                  placeholder="e.g. ENG001"
                  aria-invalid={Boolean(fieldErrors.departmentCode)}
                />
                {fieldErrors.departmentCode && (
                  <span className="hrdept-field-error">{fieldErrors.departmentCode}</span>
                )}
              </div>

              <div className="hrdept-form-group">
                <label>Description</label>
                <textarea
                  name="description"
                  rows="3"
                  value={formData.description}
                  onChange={handleInputChange}
                  onBlur={handleFieldBlur}
                  aria-invalid={Boolean(fieldErrors.description)}
                ></textarea>
                {fieldErrors.description && (
                  <span className="hrdept-field-error">{fieldErrors.description}</span>
                )}
              </div>

              <div className="hrdept-form-group">
                <label>Department Head (Manager)</label>
                <select
                  name="managerId"
                  value={formData.managerId}
                  onChange={handleInputChange}
                  onBlur={handleFieldBlur}
                  aria-invalid={Boolean(fieldErrors.managerId)}
                >
                  <option value="">None</option>
                  {managers.map(m => (
                    <option key={m._id} value={m._id}>{m.firstName} {m.lastName}</option>
                  ))}
                </select>
                {fieldErrors.managerId && (
                  <span className="hrdept-field-error">{fieldErrors.managerId}</span>
                )}
              </div>

              {editMode && (
                <div className="hrdept-form-group">
                  <label>Status</label>
                  <select name="status" value={formData.status} onChange={handleInputChange}>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              )}

              <div className="hrdept-modal-footer">
                <button type="button" className="hrdept-btn-secondary" onClick={closeModal}>Cancel</button>
                <button type="submit" className="hrdept-btn-primary" disabled={isSubmitting || !isFormValid}>
                  {isSubmitting ? 'Saving...' : (editMode ? 'Save Changes' : 'Create Department')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {isDetailsModalOpen && deptDetails && (
        <div className="hrdept-modal-overlay">
          <div className="hrdept-modal hrdept-modal-large">
            <div className="hrdept-modal-header">
              <h3>Department Details</h3>
              <button className="hrdept-modal-close" onClick={() => setIsDetailsModalOpen(false)}>&times;</button>
            </div>
            <div className="hrdept-modal-body">
              <div style={{ marginBottom: '1.5rem', paddingBottom: '1.5rem', borderBottom: '1px solid #e5e7eb' }}>
                <h2 style={{ margin: '0 0 0.5rem 0', color: '#111827' }}>{deptDetails.department.departmentName}</h2>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <span style={{ color: '#6b7280', fontSize: '0.875rem' }}>Code: {deptDetails.department.departmentCode || 'N/A'}</span>
                  <span className={`hrdept-status ${deptDetails.department.status === 'Active' ? 'hrdept-status-active' : 'hrdept-status-inactive'}`}>
                    {deptDetails.department.status}
                  </span>
                </div>
                <p style={{ marginTop: '1rem', color: '#4b5563', lineHeight: '1.5' }}>
                  {deptDetails.department.description || 'No description provided.'}
                </p>
              </div>

              <div className="hrdept-details-grid">
                <div className="hrdept-details-section">
                  <h4>Key Information</h4>
                  <p>
                    <strong>Department Head:</strong>
                    {deptDetails.department.managerId
                      ? `${deptDetails.department.managerId.firstName} ${deptDetails.department.managerId.lastName}`
                      : 'Unassigned'}
                  </p>
                  <p><strong>Total Employees:</strong> {deptDetails.employees.length}</p>
                  <p><strong>Active Projects:</strong> {deptDetails.projects.filter(p => p.status === 'Active' || p.status === 'Upcoming').length}</p>
                  <p><strong>Created On:</strong> {new Date(deptDetails.department.createdAt).toLocaleDateString()}</p>
                </div>

                <div className="hrdept-details-section">
                  <h4>Recent Projects</h4>
                  {deptDetails.projects.length > 0 ? (
                    <ul style={{ paddingLeft: '1.25rem', margin: 0, color: '#4b5563', fontSize: '0.875rem' }}>
                      {deptDetails.projects.slice(0, 4).map(p => (
                        <li key={p._id} style={{ marginBottom: '0.5rem' }}>
                          <span style={{ fontWeight: '500', color: '#111827' }}>{p.name}</span> ({p.status})
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No projects assigned to this department yet.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DepartmentManagement;
