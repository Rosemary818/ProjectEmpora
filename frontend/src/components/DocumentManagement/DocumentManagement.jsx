import React, { useState, useEffect, useRef } from 'react';
import { documentService } from '../../utils/documentService';
import { API_BASE_URL } from '../../config/api';
import './DocumentManagement.css';

const MAX_DOCUMENT_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const ALLOWED_FILE_MIMES = {
  '.pdf': ['application/pdf'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png']
};

const EMPTY_FIELD_ERRORS = {
  name: '',
  description: '',
  category: '',
  visibility: '',
  teamSelection: '',
  file: ''
};

const containsAsciiSequence = (bytes, text) => {
  const target = Array.from(text, (ch) => ch.charCodeAt(0));
  const limit = bytes.length - target.length;
  for (let i = 0; i <= limit; i++) {
    let matched = true;
    for (let j = 0; j < target.length; j++) {
      if (bytes[i + j] !== target[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
};

const DocumentManagement = ({ user, viewType }) => {
  const [documents, setDocuments] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [availableUsers, setAvailableUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  
  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fileChecking, setFileChecking] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [fieldErrors, setFieldErrors] = useState(EMPTY_FIELD_ERRORS);
  
  // Internal tab state for Employee
  const [employeeTab, setEmployeeTab] = useState('Personal'); // 'Personal' or 'Company'
  
  // Form state
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    category: '',
    visibility: (viewType === 'Employee' && employeeTab === 'Personal') ? 'Private' : 'Company',
    departmentId: '',
    targetUsers: []
  });
  
  const [certificateMetadata, setCertificateMetadata] = useState({
    certificateName: '',
    issuingOrganization: '',
    issueDate: '',
    expiryDate: '',
    certificateUrl: '',
    credentialId: ''
  });

  const [file, setFile] = useState(null);
  const fileInputRef = useRef(null);
  const isSubmittingRef = useRef(false);
  const successTimerRef = useRef(null);
  
  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const categories = (viewType === 'HR' || viewType === 'Manager' || (viewType === 'Employee' && employeeTab === 'Company'))
    ? ['Company Policy', 'HR Policy', 'Employee Handbook', 'Leave Policy', 'Attendance Policy', 'Salary Policy', 'Other Company Documents']
    : ['Resume', 'ID Proof', 'Education Certificate', 'Experience Certificate', 'Training Certificate', 'Other Personal Documents'];
  
  useEffect(() => {
    fetchDocuments();
    if (viewType === 'HR') {
      fetchTargetOptions();
    }
    return () => {
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
      }
    };
  }, [viewType]);

  const showSuccess = (message) => {
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
    }
    setSuccessMessage(message);
    successTimerRef.current = setTimeout(() => {
      setSuccessMessage('');
    }, 5000);
  };

  const fetchTargetOptions = async () => {
    try {
      const headers = { Authorization: `Bearer ${localStorage.getItem('accessToken')}` };
      const [deptRes, usersRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/departments`, { headers }),
        fetch(`${API_BASE_URL}/api/admin/employees`, { headers })
      ]);
      if (deptRes.ok) {
        const deptData = await deptRes.json();
        setDepartments((deptData.data || []).filter((d) => d.status === 'Active'));
      }
      if (usersRes.ok) {
        const usersData = await usersRes.json();
        setAvailableUsers((usersData.data || []).filter((u) => u.status === 'Active'));
      }
    } catch {
      // Non-blocking fallback for optional team/user selectors
    }
  };
  
  const fetchDocuments = async () => {
    setLoading(true);
    try {
      const data = await documentService.getDocuments();
      setDocuments(data.data.documents || []);
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to fetch documents');
    } finally {
      setLoading(false);
    }
  };

  const getFileExtension = (fileName) => {
    const idx = (fileName || '').lastIndexOf('.');
    return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
  };

  const validateFileMetadata = (selectedFile, categoryValue, certUrl) => {
    const isCert = ['Education Certificate', 'Experience Certificate', 'Training Certificate'].includes(categoryValue);
    if (!selectedFile) {
      return isCert && certUrl ? '' : 'Please select a file to upload';
    }

    const ext = getFileExtension(selectedFile.name);
    if (!ext || !ALLOWED_FILE_MIMES[ext]) {
      return 'Unsupported file type. Only PDF, DOCX, XLSX, JPG, and PNG files are allowed.';
    }

    if (selectedFile.type && !ALLOWED_FILE_MIMES[ext].includes(selectedFile.type)) {
      return 'Invalid file type. Only PDF, DOCX, XLSX, JPG, and PNG files are allowed.';
    }

    if (selectedFile.size <= 0) {
      return 'The selected file is empty or corrupted.';
    }

    if (selectedFile.size > MAX_DOCUMENT_FILE_SIZE) {
      return 'File size must not exceed 10 MB.';
    }

    return '';
  };

  const inspectFileSignature = async (selectedFile) => {
    if (!selectedFile || typeof selectedFile.slice !== 'function') {
      return '';
    }

    const ext = getFileExtension(selectedFile.name);
    try {
      if (ext === '.pdf') {
        const buf = await selectedFile.slice(0, 5).arrayBuffer();
        const bytes = new Uint8Array(buf);
        const header = String.fromCharCode(...bytes);
        return header === '%PDF-' ? '' : 'Invalid or corrupted PDF file.';
      }

      if (ext === '.png') {
        const buf = await selectedFile.slice(0, 8).arrayBuffer();
        const bytes = new Uint8Array(buf);
        const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
        const valid = bytes.length === 8 && sig.every((b, idx) => bytes[idx] === b);
        return valid ? '' : 'Invalid or corrupted PNG file.';
      }

      if (ext === '.jpg' || ext === '.jpeg') {
        const buf = await selectedFile.slice(0, 3).arrayBuffer();
        const bytes = new Uint8Array(buf);
        const valid = bytes.length === 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
        return valid ? '' : 'Invalid or corrupted JPG file.';
      }

      if (ext === '.docx' || ext === '.xlsx') {
        const buf = await selectedFile.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const isZip =
          bytes.length >= 4 &&
          bytes[0] === 0x50 &&
          bytes[1] === 0x4b &&
          (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
          (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08);
        if (!isZip) {
          return `Invalid or corrupted ${ext.slice(1).toUpperCase()} file.`;
        }
        if (ext === '.docx' && !containsAsciiSequence(bytes, 'word/')) {
          return 'Invalid or corrupted DOCX file.';
        }
        if (ext === '.xlsx' && !containsAsciiSequence(bytes, 'xl/')) {
          return 'Invalid or corrupted XLSX file.';
        }
      }
    } catch {
      return 'Unable to read the selected file. It may be corrupted.';
    }

    return '';
  };

  const validateField = (
    name,
    value,
    currentData = formData,
    selectedFile = file,
    certUrl = certificateMetadata.certificateUrl
  ) => {
    if (name === 'name') {
      const raw = typeof value === 'string' ? value : '';
      if (raw.trim().length === 0) {
        return raw.length > 0
          ? 'Document name cannot be empty or contain only spaces'
          : 'Document name is required';
      }

      const normalized = raw.trim().replace(/\s+/g, ' ');
      if (!/[A-Za-z]/.test(normalized)) {
        return /^\d+$/.test(normalized)
          ? 'Document name cannot contain numbers only; it must include at least one letter'
          : 'Document name must contain at least one alphabetic character';
      }
      if (normalized.length < 2) {
        return 'Document name must be at least 2 characters';
      }
      if (normalized.length > 100) {
        return 'Document name cannot exceed 100 characters';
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

    if (name === 'category') {
      if (!value) {
        return 'Please select a category';
      }
      if (!categories.includes(value)) {
        return 'Please select a valid category';
      }
      return '';
    }

    if (name === 'visibility') {
      if (viewType !== 'HR') {
        return '';
      }
      if (!value || !['Company', 'Team'].includes(value)) {
        return 'Please select Company (All Employees) or Team / Specific';
      }
      return '';
    }

    if (name === 'teamSelection') {
      if (viewType !== 'HR' || currentData.visibility !== 'Team') {
        return '';
      }
      const hasDept = Boolean(currentData.departmentId);
      const hasUsers = Array.isArray(currentData.targetUsers) && currentData.targetUsers.length > 0;
      if (!hasDept && !hasUsers) {
        return 'Please select a team or at least one specific user';
      }
      return '';
    }

    if (name === 'file') {
      return validateFileMetadata(selectedFile, currentData.category, certUrl);
    }

    return '';
  };

  const validateAllFields = (
    dataToValidate = formData,
    selectedFile = file,
    certUrl = certificateMetadata.certificateUrl
  ) => ({
    name: validateField('name', dataToValidate.name, dataToValidate, selectedFile, certUrl),
    description: validateField('description', dataToValidate.description, dataToValidate, selectedFile, certUrl),
    category: validateField('category', dataToValidate.category, dataToValidate, selectedFile, certUrl),
    visibility: validateField('visibility', dataToValidate.visibility, dataToValidate, selectedFile, certUrl),
    teamSelection: validateField('teamSelection', '', dataToValidate, selectedFile, certUrl),
    file: validateField('file', selectedFile, dataToValidate, selectedFile, certUrl)
  });

  const isFormValid =
    !fileChecking &&
    !fieldErrors.file &&
    !Object.values(validateAllFields(formData, file, certificateMetadata.certificateUrl)).some(Boolean);

  const handleFieldChange = (name, value) => {
    let nextValue = value;
    if (name === 'name' && typeof nextValue === 'string') {
      nextValue = nextValue.replace(/\s{2,}/g, ' ');
    }

    const nextFormData =
      name === 'visibility' && nextValue !== 'Team'
        ? { ...formData, visibility: nextValue, departmentId: '', targetUsers: [] }
        : { ...formData, [name]: nextValue };

    setFormData(nextFormData);
    if (submitError) setSubmitError('');

    if (name === 'visibility') {
      setFieldErrors((prev) => ({
        ...prev,
        visibility: validateField('visibility', nextValue, nextFormData),
        teamSelection:
          nextValue === 'Team'
            ? validateField('teamSelection', '', nextFormData)
            : ''
      }));
      return;
    }

    if (name === 'category') {
      setFieldErrors((prev) => ({
        ...prev,
        category: validateField('category', nextValue, nextFormData),
        file: prev.file ? validateField('file', file, nextFormData) : prev.file
      }));
      return;
    }

    if (name in EMPTY_FIELD_ERRORS) {
      const liveErr = validateField(name, nextValue, nextFormData);
      setFieldErrors((prev) => ({ ...prev, [name]: liveErr }));
    }
  };

  const handleTeamSelectionChange = (field, value) => {
    const nextFormData = { ...formData, [field]: value };
    setFormData(nextFormData);
    if (submitError) setSubmitError('');
    setFieldErrors((prev) => ({
      ...prev,
      teamSelection: validateField('teamSelection', '', nextFormData)
    }));
  };

  const handleFieldBlur = (name) => {
    const currentValue = formData[name];
    let nextValue = currentValue;

    if ((name === 'name' || name === 'description') && typeof currentValue === 'string' && currentValue.trim().length > 0) {
      nextValue = currentValue.trim().replace(/\s+/g, ' ');
      if (nextValue !== currentValue) {
        setFormData((prev) => ({ ...prev, [name]: nextValue }));
      }
    }

    const nextFormData = nextValue !== currentValue ? { ...formData, [name]: nextValue } : formData;
    const blurErr = validateField(name, nextValue, nextFormData);
    setFieldErrors((prev) => ({ ...prev, [name]: blurErr }));
  };

  const handleFileChange = async (e) => {
    const selectedFile = e.target.files?.[0] || null;
    if (submitError) setSubmitError('');

    if (!selectedFile) {
      setFile(null);
      setFieldErrors((prev) => ({
        ...prev,
        file: validateField('file', null, formData, null)
      }));
      return;
    }

    const metadataErr = validateFileMetadata(
      selectedFile,
      formData.category,
      certificateMetadata.certificateUrl
    );
    if (metadataErr) {
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setFieldErrors((prev) => ({ ...prev, file: metadataErr }));
      return;
    }

    setFileChecking(true);
    const sigErr = await inspectFileSignature(selectedFile);
    setFileChecking(false);

    if (sigErr) {
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setFieldErrors((prev) => ({ ...prev, file: sigErr }));
      return;
    }

    setFile(selectedFile);
    setFieldErrors((prev) => ({ ...prev, file: '' }));
  };

  const openUploadModal = () => {
    setFormData({
      name: '',
      description: '',
      category: '',
      visibility: viewType === 'Employee' ? 'Private' : 'Company',
      departmentId: '',
      targetUsers: []
    });
    setCertificateMetadata({
      certificateName: '',
      issuingOrganization: '',
      issueDate: '',
      expiryDate: '',
      certificateUrl: '',
      credentialId: ''
    });
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setSubmitError('');
    setSuccessMessage('');
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setSubmitError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current || fileChecking) return;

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
    setSubmitError('');

    const errors = validateAllFields(preparedData, file, certificateMetadata.certificateUrl);
    if (fieldErrors.file && !errors.file) {
      errors.file = fieldErrors.file;
    }
    setFieldErrors(errors);

    if (Object.values(errors).some(Boolean)) {
      return;
    }

    const isCertificate = ['Education Certificate', 'Experience Certificate', 'Training Certificate'].includes(preparedData.category);

    const formPayload = new FormData();
    formPayload.append('name', preparedData.name);
    formPayload.append('description', preparedData.description);
    formPayload.append('category', preparedData.category);
    formPayload.append('visibility', preparedData.visibility);

    if (preparedData.visibility === 'Team') {
      if (preparedData.departmentId) {
        formPayload.append('departmentId', preparedData.departmentId);
      }
      if (preparedData.targetUsers.length > 0) {
        formPayload.append('targetUsers', JSON.stringify(preparedData.targetUsers));
      }
    }
    
    if (file) {
      formPayload.append('file', file);
    }
    
    if (isCertificate) {
      formPayload.append('certificateMetadata', JSON.stringify(certificateMetadata));
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    
    try {
      const res = await documentService.uploadDocument(formPayload);
      closeModal();
      setFormData({
        name: '',
        description: '',
        category: '',
        visibility: viewType === 'Employee' ? 'Private' : 'Company',
        departmentId: '',
        targetUsers: []
      });
      setCertificateMetadata({
        certificateName: '',
        issuingOrganization: '',
        issueDate: '',
        expiryDate: '',
        certificateUrl: '',
        credentialId: ''
      });
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      showSuccess(res.message || 'Document uploaded successfully');
      fetchDocuments();
    } catch (err) {
      if (err.errors && typeof err.errors === 'object') {
        setFieldErrors((prev) => ({
          ...prev,
          name: err.errors.name || prev.name,
          description: err.errors.description || prev.description,
          category: err.errors.category || prev.category,
          visibility: err.errors.visibility || prev.visibility,
          teamSelection: err.errors.teamSelection || prev.teamSelection,
          file: err.errors.file || prev.file
        }));
        if (Object.keys(err.errors).length === 0) {
          setSubmitError(err.message || 'Upload failed');
        }
      } else {
        setSubmitError(err.message || 'Upload failed');
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleDownload = async (doc) => {
    try {
      await documentService.downloadDocument(doc._id, doc.fileName);
    } catch (err) {
      alert(err.message || 'Download failed');
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm("Are you sure you want to delete this document?")) {
      try {
        await documentService.deleteDocument(id);
        fetchDocuments();
      } catch (err) {
        alert(err.message || 'Delete failed');
      }
    }
  };

  // Filter documents
  const filteredDocs = documents.filter(doc => {
    const matchesSearch = doc.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = categoryFilter ? doc.category === categoryFilter : true;
    
    let matchesVisibility = true;
    if (viewType === 'Employee') {
        if (employeeTab === 'Personal') {
            matchesVisibility = doc.visibility === 'Private';
        } else {
            matchesVisibility = doc.visibility !== 'Private';
        }
    }
    
    return matchesSearch && matchesCategory && matchesVisibility;
  });

  return (
    <div className="doc-management">
      {viewType === 'Employee' && (
        <div className="doc-tabs">
          <button className={`doc-tab ${employeeTab === 'Personal' ? 'active' : ''}`} onClick={() => setEmployeeTab('Personal')}>My Documents</button>
          <button className={`doc-tab ${employeeTab === 'Company' ? 'active' : ''}`} onClick={() => setEmployeeTab('Company')}>Company Documents</button>
        </div>
      )}

      <div className="doc-header">
        <h2>{viewType === 'HR' ? 'Company Documents' : viewType === 'Employee' ? (employeeTab === 'Personal' ? 'My Documents' : 'Company Documents') : 'Company Documents'}</h2>
        {(viewType === 'HR' || (viewType === 'Employee' && employeeTab === 'Personal')) && (
          <button className="btn-primary" onClick={openUploadModal}>
            Upload Document
          </button>
        )}
      </div>

      {successMessage && <div className="doc-alert-success">{successMessage}</div>}

      <div className="doc-filters">
        <input 
          type="text" 
          placeholder="Search documents..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="doc-input"
        />
        <select 
          value={categoryFilter} 
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="doc-select"
        >
          <option value="">All Categories</option>
          {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
        </select>
      </div>

      {loading ? (
        <div>Loading documents...</div>
      ) : error ? (
        <div className="doc-error">{error}</div>
      ) : (
        <div className="doc-table-container">
          <table className="doc-table">
            <thead>
              <tr>
                <th>Document Name</th>
                <th>Category</th>
                <th>Visibility</th>
                <th>Size</th>
                <th>Uploaded By</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredDocs.length > 0 ? filteredDocs.map(doc => (
                <tr key={doc._id}>
                  <td>{doc.name}</td>
                  <td>{doc.category}</td>
                  <td>
                     <span className={`visibility-badge ${doc.visibility.toLowerCase()}`}>
                       {doc.visibility}
                     </span>
                  </td>
                  <td>{doc.fileSize ? `${(doc.fileSize / 1024 / 1024).toFixed(2)} MB` : '-'}</td>
                  <td>{doc.uploadedBy?.firstName} {doc.uploadedBy?.lastName}</td>
                  <td>{new Date(doc.createdAt).toLocaleDateString()}</td>
                  <td>
                    {doc.certificateMetadata?.certificateUrl ? (
                      <a href={doc.certificateMetadata.certificateUrl} target="_blank" rel="noopener noreferrer" className="btn-text">View Certificate</a>
                    ) : (
                      <button className="btn-text" onClick={() => handleDownload(doc)}>Download</button>
                    )}
                    {((user.role === 'HRAdmin' || user.role === 'SuperAdmin') || 
                      (doc.ownerId && doc.ownerId._id === user._id) || 
                      (doc.ownerId === user._id)) && (
                      <button className="btn-text-danger" onClick={() => handleDelete(doc._id)}>Delete</button>
                    )}
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan="7" className="text-center">No documents found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <div className="doc-modal-overlay">
          <div className="doc-modal">
            <h3>Upload Document</h3>
            <form onSubmit={handleSubmit} noValidate>
              {submitError && <div className="doc-error">{submitError}</div>}
              <div className="form-group">
                <label>Document Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  onBlur={() => handleFieldBlur('name')}
                  className="doc-input"
                  aria-invalid={Boolean(fieldErrors.name)}
                />
                {fieldErrors.name && <span className="doc-field-error">{fieldErrors.name}</span>}
              </div>
              <div className="form-group">
                <label>Description</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => handleFieldChange('description', e.target.value)}
                  onBlur={() => handleFieldBlur('description')}
                  className="doc-input"
                  aria-invalid={Boolean(fieldErrors.description)}
                ></textarea>
                {fieldErrors.description && <span className="doc-field-error">{fieldErrors.description}</span>}
              </div>
              <div className="form-group">
                <label>Category</label>
                <select
                  value={formData.category}
                  onChange={(e) => handleFieldChange('category', e.target.value)}
                  onBlur={() => handleFieldBlur('category')}
                  className="doc-select"
                  aria-invalid={Boolean(fieldErrors.category)}
                >
                  <option value="">Select Category</option>
                  {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                </select>
                {fieldErrors.category && <span className="doc-field-error">{fieldErrors.category}</span>}
              </div>
              
              {viewType === 'HR' && (
                <div className="form-group">
                  <label>Visibility</label>
                  <select
                    value={formData.visibility}
                    onChange={(e) => handleFieldChange('visibility', e.target.value)}
                    onBlur={() => handleFieldBlur('visibility')}
                    className="doc-select"
                    aria-invalid={Boolean(fieldErrors.visibility)}
                  >
                    <option value="Company">Company (All Employees)</option>
                    <option value="Team">Team / Specific</option>
                  </select>
                  {fieldErrors.visibility && <span className="doc-field-error">{fieldErrors.visibility}</span>}
                </div>
              )}

              {viewType === 'HR' && formData.visibility === 'Team' && (
                <>
                  <div className="form-group">
                    <label>Select Team / Department</label>
                    <select
                      value={formData.departmentId}
                      onChange={(e) => handleTeamSelectionChange('departmentId', e.target.value)}
                      onBlur={() => handleFieldBlur('teamSelection')}
                      className="doc-select"
                      aria-invalid={Boolean(fieldErrors.teamSelection)}
                    >
                      <option value="">Select Team / Department (Optional if users selected)</option>
                      {departments.map((dept) => (
                        <option key={dept._id} value={dept._id}>{dept.departmentName}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Select Specific Users</label>
                    <select
                      multiple
                      value={formData.targetUsers}
                      onChange={(e) => {
                        const selected = Array.from(e.target.selectedOptions, (opt) => opt.value);
                        handleTeamSelectionChange('targetUsers', selected);
                      }}
                      onBlur={() => handleFieldBlur('teamSelection')}
                      className="doc-select"
                      aria-invalid={Boolean(fieldErrors.teamSelection)}
                    >
                      {availableUsers.map((u) => (
                        <option key={u._id} value={u._id}>
                          {u.firstName} {u.lastName} ({u.role})
                        </option>
                      ))}
                    </select>
                    {fieldErrors.teamSelection && <span className="doc-field-error">{fieldErrors.teamSelection}</span>}
                  </div>
                </>
              )}

              {['Education Certificate', 'Experience Certificate', 'Training Certificate'].includes(formData.category) && (
                <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: '8px', marginBottom: '1rem', border: '1px solid #e2e8f0' }}>
                  <h4 style={{ margin: '0 0 1rem 0' }}>Certificate Details</h4>
                  <div className="form-group">
                    <label>Certificate Name *</label>
                    <input required type="text" value={certificateMetadata.certificateName} onChange={e => setCertificateMetadata({...certificateMetadata, certificateName: e.target.value})} className="doc-input" />
                  </div>
                  <div className="form-group">
                    <label>Issuing Organization *</label>
                    <input required type="text" value={certificateMetadata.issuingOrganization} onChange={e => setCertificateMetadata({...certificateMetadata, issuingOrganization: e.target.value})} className="doc-input" />
                  </div>
                  <div className="form-group">
                    <label>Issue Date *</label>
                    <input required type="date" value={certificateMetadata.issueDate} onChange={e => setCertificateMetadata({...certificateMetadata, issueDate: e.target.value})} className="doc-input" />
                  </div>
                  <div className="form-group">
                    <label>Expiry Date (Optional)</label>
                    <input type="date" value={certificateMetadata.expiryDate} onChange={e => setCertificateMetadata({...certificateMetadata, expiryDate: e.target.value})} className="doc-input" />
                  </div>
                  <div className="form-group">
                    <label>Certificate URL *</label>
                    <input required type="url" placeholder="https://" value={certificateMetadata.certificateUrl} onChange={e => setCertificateMetadata({...certificateMetadata, certificateUrl: e.target.value})} className="doc-input" />
                  </div>
                  <div className="form-group">
                    <label>Credential ID (Optional)</label>
                    <input type="text" value={certificateMetadata.credentialId} onChange={e => setCertificateMetadata({...certificateMetadata, credentialId: e.target.value})} className="doc-input" />
                  </div>
                </div>
              )}

              <div className="form-group">
                <label>File (PDF, DOCX, XLSX, JPG, PNG) {['Education Certificate', 'Experience Certificate', 'Training Certificate'].includes(formData.category) ? '(Optional for Certificates)' : ''}</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png"
                  onChange={handleFileChange}
                  onBlur={() => handleFieldBlur('file')}
                  className="doc-file-input"
                  aria-invalid={Boolean(fieldErrors.file)}
                />
                {fieldErrors.file && <span className="doc-field-error">{fieldErrors.file}</span>}
              </div>
              
              <div className="doc-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={isSubmitting || fileChecking || !isFormValid}>
                  {isSubmitting ? 'Uploading...' : 'Upload'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DocumentManagement;
