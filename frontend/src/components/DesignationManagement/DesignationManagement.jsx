import React, { useState, useEffect, useRef } from 'react';
import './DesignationManagement.css';
import { API_BASE_URL } from '../../config/api';

const EMPTY_CREATE_ERRORS = {
  designationName: '',
  designationCode: '',
  departmentId: '',
  description: ''
};

const DesignationManagement = () => {
  const [designations, setDesignations] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [deptFilter, setDeptFilter] = useState('All');
  
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  
  const [selectedDesignation, setSelectedDesignation] = useState(null);
  
  const [formData, setFormData] = useState({
    designationName: '',
    designationCode: '',
    departmentId: '',
    description: '',
    status: 'Active'
  });
  const [fieldErrors, setFieldErrors] = useState(EMPTY_CREATE_ERRORS);
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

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

  const fetchData = async () => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('accessToken')}` };
      
      const [desigRes, deptRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/designations`, { headers }),
        fetch(`${API_BASE_URL}/api/departments`, { headers })
      ]);
      
      const desigData = await desigRes.json();
      const deptData = await deptRes.json();
      
      if (desigRes.ok) {
        setDesignations(desigData.data);
      } else {
        setError(desigData.message || 'Failed to fetch designations');
      }

      if (deptRes.ok) {
        setDepartments(deptData.data);
      }
    } catch (err) {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  };

  const validateCreateField = (name, value, currentData = formData) => {
    if (name === 'designationName') {
      const raw = typeof value === 'string' ? value : '';
      const trimmed = raw.trim();

      if (!trimmed) {
        return raw.length > 0
          ? 'Designation name cannot be empty or contain only spaces'
          : 'Designation name is required';
      }
      if (/\s{2,}/.test(trimmed)) {
        return 'Designation name cannot contain multiple consecutive spaces';
      }
      if (!/^[A-Za-z0-9 -]+$/.test(trimmed)) {
        return 'Designation name can only contain letters, numbers, spaces, and hyphens';
      }
      if (!/[A-Za-z]/.test(trimmed)) {
        return /^\d+$/.test(trimmed)
          ? 'Designation name cannot contain numbers only; it must include at least one letter'
          : 'Designation name must contain at least one alphabetic character';
      }
      if (/^[-]|[-]$/.test(trimmed) || /-\s*-/.test(trimmed)) {
        return 'Hyphens must be placed appropriately within the designation name';
      }
      if (trimmed.length < 2) {
        return 'Designation name must be at least 2 characters';
      }
      if (trimmed.length > 50) {
        return 'Designation name cannot exceed 50 characters';
      }

      if (currentData.departmentId) {
        const isDuplicate = designations.some(
          (d) =>
            (d.departmentId?._id || d.departmentId) === currentData.departmentId &&
            (d.designationName || '').trim().toLowerCase() === trimmed.toLowerCase()
        );
        if (isDuplicate) {
          return 'A designation with this name already exists in the selected department';
        }
      }
      return '';
    }

    if (name === 'designationCode') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') {
        return '';
      }
      if (!/^[A-Z0-9-]+$/.test(raw)) {
        if (/\s/.test(raw)) {
          return 'Designation code cannot contain spaces';
        }
        if (/[a-z]/.test(raw)) {
          return 'Designation code must use uppercase letters, numbers, and hyphens only';
        }
        return 'Designation code can only contain uppercase letters, numbers, and hyphens';
      }

      const isDuplicate = designations.some(
        (d) => (d.designationCode || '').toUpperCase() === raw.toUpperCase()
      );
      if (isDuplicate) {
        return 'Designation code already exists';
      }
      return '';
    }

    if (name === 'departmentId') {
      if (!value) {
        return 'Please select a department';
      }
      const isValidDept = departments.some(
        (d) => d._id === value && d.status === 'Active'
      );
      if (!isValidDept) {
        return 'Please select a valid active department';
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

    return '';
  };

  const validateAllCreateFields = (dataToValidate) => ({
    designationName: validateCreateField('designationName', dataToValidate.designationName, dataToValidate),
    designationCode: validateCreateField('designationCode', dataToValidate.designationCode, dataToValidate),
    departmentId: validateCreateField('departmentId', dataToValidate.departmentId, dataToValidate),
    description: validateCreateField('description', dataToValidate.description, dataToValidate)
  });

  const isCreateFormValid = !Object.values(validateAllCreateFields(formData)).some(Boolean);

  const handleCreateInputChange = (e) => {
    const { name } = e.target;
    let { value } = e.target;

    if (name === 'designationName') {
      value = value.replace(/\s{2,}/g, ' ');
    }

    const nextFormData = { ...formData, [name]: value };
    setFormData(nextFormData);
    if (submitError) setSubmitError('');

    if (name in EMPTY_CREATE_ERRORS) {
      const liveError = validateCreateField(name, value, nextFormData);
      setFieldErrors((prev) => {
        const updated = { ...prev, [name]: liveError };
        if (name === 'departmentId' && (nextFormData.designationName !== '' || prev.designationName)) {
          updated.designationName = validateCreateField(
            'designationName',
            nextFormData.designationName,
            nextFormData
          );
        }
        return updated;
      });
    }
  };

  const handleCreateFieldBlur = (e) => {
    const { name, value } = e.target;
    let nextValue = value;

    if (name === 'designationName' && value.trim().length > 0) {
      nextValue = value.trim().replace(/\s{2,}/g, ' ');
    } else if (name === 'description' && value.trim().length > 0) {
      nextValue = value.trim().replace(/\s+/g, ' ');
    }

    const nextFormData = nextValue !== value ? { ...formData, [name]: nextValue } : formData;
    if (nextValue !== value) {
      setFormData(nextFormData);
    }

    if (name in EMPTY_CREATE_ERRORS) {
      const blurError = validateCreateField(name, nextValue, nextFormData);
      setFieldErrors((prev) => ({ ...prev, [name]: blurError }));
    }
  };

  const closeCreateModal = () => {
    setIsCreateModalOpen(false);
    setFieldErrors(EMPTY_CREATE_ERRORS);
    setSubmitError('');
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    const preparedData = {
      ...formData,
      designationName:
        formData.designationName.trim().length > 0
          ? formData.designationName.trim().replace(/\s{2,}/g, ' ')
          : formData.designationName,
      description:
        formData.description.trim().length > 0
          ? formData.description.trim().replace(/\s+/g, ' ')
          : formData.description
    };

    setFormData(preparedData);
    setSubmitError('');

    const errors = validateAllCreateFields(preparedData);
    setFieldErrors(errors);

    if (Object.values(errors).some(Boolean)) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    
    try {
      const res = await fetch(`${API_BASE_URL}/api/designations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(preparedData)
      });
      
      const data = await res.json();
      
      if (res.ok) {
        fetchData();
        closeCreateModal();
        resetForm();
        showSuccess(data.message || 'Designation created successfully');
      } else {
        if (data.errors && typeof data.errors === 'object') {
          setFieldErrors((prev) => ({
            ...prev,
            designationName: data.errors.designationName || prev.designationName,
            designationCode: data.errors.designationCode || prev.designationCode,
            departmentId: data.errors.departmentId || prev.departmentId,
            description: data.errors.description || prev.description
          }));
          if (Object.keys(data.errors).length === 0) {
            setSubmitError(data.message || data.error || 'Failed to create designation');
          }
        } else {
          setSubmitError(data.message || data.error || 'Failed to create designation');
        }
      }
    } catch (err) {
      setSubmitError('Network error. Please try again.');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    try {
      const res = await fetch(`${API_BASE_URL}/api/designations/${selectedDesignation._id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(formData)
      });
      
      const data = await res.json();
      
      if (res.ok) {
        fetchData();
        setIsEditModalOpen(false);
      } else {
        alert(data.message || 'Failed to update designation');
      }
    } catch (err) {
      alert('Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleStatus = async (designation) => {
    const newStatus = designation.status === 'Active' ? 'Inactive' : 'Active';
    const action = newStatus === 'Active' ? 'activate' : 'deactivate';
    
    if (!window.confirm(`Are you sure you want to ${action} the ${designation.designationName} designation?`)) return;
    
    try {
      const res = await fetch(`${API_BASE_URL}/api/designations/${designation._id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify({ status: newStatus })
      });
      
      const data = await res.json();
      
      if (res.ok) {
        fetchData();
      } else {
        alert(data.message || 'Failed to update status');
      }
    } catch (err) {
      alert('Network error');
    }
  };

  const openCreateModal = () => {
    resetForm();
    setFieldErrors(EMPTY_CREATE_ERRORS);
    setSubmitError('');
    setSuccessMessage('');
    setIsCreateModalOpen(true);
  };

  const openEditModal = (designation) => {
    setSelectedDesignation(designation);
    setFormData({
      designationName: designation.designationName,
      designationCode: designation.designationCode || '',
      departmentId: designation.departmentId?._id || '',
      description: designation.description || '',
      status: designation.status
    });
    setIsEditModalOpen(true);
  };

  const openDetailsModal = (designation) => {
    setSelectedDesignation(designation);
    setIsDetailsModalOpen(true);
  };

  const resetForm = () => {
    setFormData({
      designationName: '',
      designationCode: '',
      departmentId: '',
      description: '',
      status: 'Active'
    });
  };

  const filteredDesignations = designations.filter(desig => {
    const matchesSearch = desig.designationName.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          (desig.designationCode && desig.designationCode.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesStatus = statusFilter === 'All' || desig.status === statusFilter;
    const matchesDept = deptFilter === 'All' || (desig.departmentId && desig.departmentId._id === deptFilter);
    return matchesSearch && matchesStatus && matchesDept;
  });

  if (loading) return <div className="hrdesig-loading">Loading designations...</div>;

  return (
    <div className="hrdesig-container">
      <div className="hrdesig-header">
        <div>
          <h2>Designation Management</h2>
          <p className="hrdesig-subtitle">Create and manage company designations / job titles</p>
        </div>
        <button className="hrdesig-btn-primary" onClick={openCreateModal}>
          + Create Designation
        </button>
      </div>

      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
        <input 
          type="text" 
          placeholder="Search by name or code..." 
          style={{ padding: '0.625rem', border: '1px solid #d1d5db', borderRadius: '6px', flex: 1 }}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <select 
          style={{ padding: '0.625rem', border: '1px solid #d1d5db', borderRadius: '6px' }}
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
        >
          <option value="All">All Departments</option>
          {departments.map(dept => (
            <option key={dept._id} value={dept._id}>{dept.departmentName}</option>
          ))}
        </select>
        <select 
          style={{ padding: '0.625rem', border: '1px solid #d1d5db', borderRadius: '6px' }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      {error && <div className="hrdesig-alert-danger">{error}</div>}
      {successMessage && <div className="hrdesig-alert-success">{successMessage}</div>}

      <div className="hrdesig-card">
        <div className="hrdesig-card-body">
          <div className="hrdesig-table-wrapper">
            <table className="hrdesig-table">
              <thead>
                <tr>
                  <th>Designation</th>
                  <th>Department</th>
                  <th>Description</th>
                  <th>Employees</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDesignations.map(desig => (
                  <tr key={desig._id}>
                    <td>
                      <div className="hrdesig-name">{desig.designationName}</div>
                      <div className="hrdesig-code">{desig.designationCode}</div>
                    </td>
                    <td>
                      {desig.departmentId ? desig.departmentId.departmentName : 'Unassigned'}
                    </td>
                    <td>
                      <div className="hrdesig-desc">{desig.description || '-'}</div>
                    </td>
                    <td>
                      <strong>{desig.employeeCount || 0}</strong>
                    </td>
                    <td>
                      <span className={`hrdesig-status ${desig.status === 'Active' ? 'hrdesig-status-active' : 'hrdesig-status-inactive'}`}>
                        {desig.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button className="hrdesig-btn-small" onClick={() => openDetailsModal(desig)}>View</button>
                        <button className="hrdesig-btn-small" onClick={() => openEditModal(desig)}>Edit</button>
                        <button 
                          className={`hrdesig-btn-small ${desig.status === 'Active' ? 'hrdesig-btn-danger' : 'hrdesig-btn-success'}`}
                          onClick={() => toggleStatus(desig)}
                        >
                          {desig.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredDesignations.length === 0 && (
                  <tr>
                    <td colSpan="6" className="hrdesig-empty">No designations found matching your criteria.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Create Modal */}
      {isCreateModalOpen && (
        <div className="hrdesig-modal-overlay">
          <div className="hrdesig-modal">
            <div className="hrdesig-modal-header">
              <h3>Create New Designation</h3>
              <button type="button" className="hrdesig-modal-close" onClick={closeCreateModal}>&times;</button>
            </div>
            <form onSubmit={handleCreateSubmit} noValidate>
              <div className="hrdesig-modal-body">
                {submitError && (
                  <div className="hrdesig-alert-danger">{submitError}</div>
                )}
                <div className="hrdesig-form-group">
                  <label>Designation Name *</label>
                  <input 
                    type="text" 
                    name="designationName"
                    value={formData.designationName} 
                    onChange={handleCreateInputChange}
                    onBlur={handleCreateFieldBlur}
                    aria-invalid={Boolean(fieldErrors.designationName)}
                  />
                  {fieldErrors.designationName && (
                    <span className="hrdesig-field-error">{fieldErrors.designationName}</span>
                  )}
                </div>
                <div className="hrdesig-form-group">
                  <label>Designation Code (Auto-generated if empty)</label>
                  <input 
                    type="text" 
                    name="designationCode"
                    value={formData.designationCode} 
                    onChange={handleCreateInputChange}
                    onBlur={handleCreateFieldBlur}
                    aria-invalid={Boolean(fieldErrors.designationCode)}
                  />
                  {fieldErrors.designationCode && (
                    <span className="hrdesig-field-error">{fieldErrors.designationCode}</span>
                  )}
                </div>
                <div className="hrdesig-form-group">
                  <label>Department *</label>
                  <select 
                    name="departmentId"
                    value={formData.departmentId} 
                    onChange={handleCreateInputChange}
                    onBlur={handleCreateFieldBlur}
                    aria-invalid={Boolean(fieldErrors.departmentId)}
                  >
                    <option value="">Select Department</option>
                    {departments.filter(d => d.status === 'Active').map(dept => (
                      <option key={dept._id} value={dept._id}>{dept.departmentName}</option>
                    ))}
                  </select>
                  {fieldErrors.departmentId && (
                    <span className="hrdesig-field-error">{fieldErrors.departmentId}</span>
                  )}
                </div>
                <div className="hrdesig-form-group">
                  <label>Description</label>
                  <textarea 
                    name="description"
                    rows="3" 
                    value={formData.description} 
                    onChange={handleCreateInputChange}
                    onBlur={handleCreateFieldBlur}
                    aria-invalid={Boolean(fieldErrors.description)}
                  ></textarea>
                  {fieldErrors.description && (
                    <span className="hrdesig-field-error">{fieldErrors.description}</span>
                  )}
                </div>
              </div>
              <div className="hrdesig-modal-footer">
                <button type="button" className="hrdesig-btn-secondary" onClick={closeCreateModal}>Cancel</button>
                <button type="submit" className="hrdesig-btn-primary" disabled={isSubmitting || !isCreateFormValid}>
                  {isSubmitting ? 'Creating...' : 'Create Designation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {isEditModalOpen && selectedDesignation && (
        <div className="hrdesig-modal-overlay">
          <div className="hrdesig-modal">
            <div className="hrdesig-modal-header">
              <h3>Edit Designation</h3>
              <button className="hrdesig-modal-close" onClick={() => setIsEditModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleEditSubmit}>
              <div className="hrdesig-modal-body">
                <div className="hrdesig-form-group">
                  <label>Designation Name *</label>
                  <input 
                    type="text" 
                    required 
                    value={formData.designationName} 
                    onChange={(e) => setFormData({...formData, designationName: e.target.value})} 
                  />
                </div>
                <div className="hrdesig-form-group">
                  <label>Designation Code</label>
                  <input 
                    type="text" 
                    value={formData.designationCode} 
                    onChange={(e) => setFormData({...formData, designationCode: e.target.value})} 
                  />
                </div>
                <div className="hrdesig-form-group">
                  <label>Department *</label>
                  <select 
                    required
                    value={formData.departmentId} 
                    onChange={(e) => setFormData({...formData, departmentId: e.target.value})} 
                  >
                    <option value="">Select Department</option>
                    {departments.map(dept => (
                      <option key={dept._id} value={dept._id}>{dept.departmentName}</option>
                    ))}
                  </select>
                </div>
                <div className="hrdesig-form-group">
                  <label>Description</label>
                  <textarea 
                    rows="3" 
                    value={formData.description} 
                    onChange={(e) => setFormData({...formData, description: e.target.value})} 
                  ></textarea>
                </div>
                <div className="hrdesig-form-group">
                  <label>Status</label>
                  <select 
                    value={formData.status} 
                    onChange={(e) => setFormData({...formData, status: e.target.value})}
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="hrdesig-modal-footer">
                <button type="button" className="hrdesig-btn-secondary" onClick={() => setIsEditModalOpen(false)}>Cancel</button>
                <button type="submit" className="hrdesig-btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {isDetailsModalOpen && selectedDesignation && (
        <div className="hrdesig-modal-overlay">
          <div className="hrdesig-modal hrdesig-modal-large">
            <div className="hrdesig-modal-header">
              <h3>Designation Details</h3>
              <button className="hrdesig-modal-close" onClick={() => setIsDetailsModalOpen(false)}>&times;</button>
            </div>
            <div className="hrdesig-modal-body">
              <div className="hrdesig-details-grid">
                <div className="hrdesig-details-section">
                  <h4>General Information</h4>
                  <p><strong>Name:</strong> {selectedDesignation.designationName}</p>
                  <p><strong>Code:</strong> {selectedDesignation.designationCode}</p>
                  <p><strong>Department:</strong> {selectedDesignation.departmentId?.departmentName || 'N/A'}</p>
                  <p><strong>Status:</strong> <span className={`hrdesig-status ${selectedDesignation.status === 'Active' ? 'hrdesig-status-active' : 'hrdesig-status-inactive'}`}>{selectedDesignation.status}</span></p>
                  <p><strong>Created:</strong> {new Date(selectedDesignation.createdAt).toLocaleDateString()}</p>
                </div>
                <div className="hrdesig-details-section">
                  <h4>Statistics & Description</h4>
                  <p><strong>Employees:</strong> {selectedDesignation.employeeCount} assigned</p>
                  <p style={{ marginTop: '1rem', color: '#111827', fontWeight: 500 }}>Description:</p>
                  <p style={{ whiteSpace: 'pre-wrap', background: '#fff', padding: '0.75rem', borderRadius: '4px', border: '1px solid #e5e7eb' }}>
                    {selectedDesignation.description || 'No description provided.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DesignationManagement;
