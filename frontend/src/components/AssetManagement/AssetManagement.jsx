import React, { useState, useEffect, useRef } from 'react';
import './AssetManagement.css';
import { API_BASE_URL } from '../../config/api';

const ALLOWED_ASSET_CATEGORIES = [
  'Laptop',
  'Desktop',
  'Monitor',
  'Keyboard',
  'Mouse',
  'Mobile Phone',
  'Tablet',
  'Headset',
  'ID Card',
  'Access Card',
  'Other'
];

const ALLOWED_ASSET_CONDITIONS = ['New', 'Good', 'Fair', 'Damaged'];

const INITIAL_ADD_FORM_DATA = {
  assetId: '',
  assetName: '',
  category: '',
  condition: 'New',
  brand: '',
  deviceModel: '',
  serialNumber: '',
  purchaseDate: ''
};

const EMPTY_ADD_FIELD_ERRORS = {
  assetId: '',
  assetName: '',
  category: '',
  condition: '',
  brand: '',
  deviceModel: '',
  serialNumber: '',
  purchaseDate: ''
};

const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const normalizeSingleLineSpaces = (value) => value.trim().replace(/\s+/g, ' ');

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

const validateAssetField = (fieldName, value, existingAssets = []) => {
  if (fieldName === 'assetId') {
    const raw = typeof value === 'string' ? value : '';
    if (raw.trim().length === 0) {
      return raw.length > 0
        ? 'Asset ID cannot be empty or contain only spaces'
        : 'Asset ID is required';
    }
    const trimmed = raw.trim();
    if (/\s/.test(trimmed)) {
      return 'Asset ID cannot contain spaces';
    }
    if (!/^[A-Za-z0-9-]+$/.test(trimmed)) {
      return 'Asset ID can only contain letters, numbers, and hyphens';
    }
    if (!/[A-Za-z0-9]/.test(trimmed)) {
      return 'Asset ID must contain letters and/or numbers';
    }
    if (!/^[A-Za-z0-9]/.test(trimmed) || !/[A-Za-z0-9]$/.test(trimmed)) {
      return 'Asset ID must start and end with a letter or number';
    }
    if (/--/.test(trimmed)) {
      return 'Asset ID cannot contain consecutive hyphens';
    }
    if (trimmed.length < 3) {
      return 'Asset ID must be at least 3 characters';
    }
    if (trimmed.length > 30) {
      return 'Asset ID cannot exceed 30 characters';
    }
    const duplicate = existingAssets.some(
      (a) => (a.assetId || '').trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      return 'Asset ID already exists';
    }
    return '';
  }

  if (fieldName === 'assetName') {
    const raw = typeof value === 'string' ? value : '';
    if (raw.trim().length === 0) {
      return raw.length > 0
        ? 'Asset name cannot be empty or contain only spaces'
        : 'Asset name is required';
    }
    const normalized = normalizeSingleLineSpaces(raw);
    if (!/^[A-Za-z0-9 -]+$/.test(normalized)) {
      return 'Asset name can only contain letters, numbers, spaces, and hyphens';
    }
    if (!/[A-Za-z]/.test(normalized)) {
      return /^\d+$/.test(normalized)
        ? 'Asset name cannot contain numbers only; it must include at least one letter'
        : 'Asset name must contain at least one alphabetic character';
    }
    if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9]$/.test(normalized)) {
      return 'Asset name must start and end with a letter or number';
    }
    if (/-\s*-/.test(normalized)) {
      return 'Asset name cannot contain consecutive hyphens';
    }
    if (hasRepeatedMeaninglessLetters(normalized)) {
      return 'Asset name must contain meaningful text without repeated random characters';
    }
    if (!hasMeaningfulWords(normalized)) {
      return 'Asset name must contain meaningful text';
    }
    if (normalized.length < 2) {
      return 'Asset name must be at least 2 characters';
    }
    if (normalized.length > 100) {
      return 'Asset name cannot exceed 100 characters';
    }
    return '';
  }

  if (fieldName === 'category') {
    if (!value || !ALLOWED_ASSET_CATEGORIES.includes(value)) {
      return 'Please select a valid category';
    }
    return '';
  }

  if (fieldName === 'condition') {
    if (!value || !ALLOWED_ASSET_CONDITIONS.includes(value)) {
      return 'Please select a valid condition';
    }
    return '';
  }

  if (fieldName === 'brand') {
    const raw = typeof value === 'string' ? value : '';
    if (raw === '') {
      return '';
    }
    if (raw.trim().length === 0) {
      return 'Brand cannot contain only spaces';
    }
    const normalized = normalizeSingleLineSpaces(raw);
    if (!/^[A-Za-z0-9 .&'-]+$/.test(normalized)) {
      return 'Brand can only contain letters, numbers, spaces, and standard punctuation (. & \' -)';
    }
    if (!/[A-Za-z]/.test(normalized)) {
      return /^\d+$/.test(normalized)
        ? 'Brand cannot contain numbers only; it must include at least one letter'
        : 'Brand must contain at least one alphabetic character';
    }
    if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9.]$/.test(normalized)) {
      return 'Brand must start with a letter or number and end cleanly';
    }
    if (/([.&'-])\s*\1/.test(normalized)) {
      return 'Brand cannot contain consecutive punctuation';
    }
    if (hasRepeatedMeaninglessLetters(normalized)) {
      return 'Brand must contain meaningful text without repeated random characters';
    }
    if (!hasMeaningfulWords(normalized)) {
      return 'Brand must contain meaningful text';
    }
    if (normalized.length > 100) {
      return 'Brand cannot exceed 100 characters';
    }
    return '';
  }

  if (fieldName === 'deviceModel') {
    const raw = typeof value === 'string' ? value : '';
    if (raw === '') {
      return '';
    }
    if (raw.trim().length === 0) {
      return 'Model cannot contain only spaces';
    }
    const normalized = normalizeSingleLineSpaces(raw);
    if (!/^[A-Za-z0-9 -]+$/.test(normalized)) {
      return 'Model can only contain letters, numbers, spaces, and hyphens';
    }
    if (!/[A-Za-z0-9]/.test(normalized)) {
      return 'Model cannot contain special characters alone';
    }
    if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9]$/.test(normalized)) {
      return 'Model must start and end with a letter or number';
    }
    if (/-\s*-/.test(normalized)) {
      return 'Model cannot contain consecutive hyphens';
    }
    if (normalized.length > 100) {
      return 'Model cannot exceed 100 characters';
    }
    return '';
  }

  if (fieldName === 'serialNumber') {
    const raw = typeof value === 'string' ? value : '';
    if (raw === '') {
      return '';
    }
    if (raw.trim().length === 0) {
      return 'Serial number cannot contain only spaces';
    }
    const trimmed = raw.trim();
    if (/\s/.test(trimmed)) {
      return 'Serial number cannot contain spaces';
    }
    if (!/^[A-Za-z0-9-]+$/.test(trimmed)) {
      return 'Serial number can only contain letters, numbers, and hyphens';
    }
    if (!/[A-Za-z0-9]/.test(trimmed)) {
      return 'Serial number cannot contain special characters alone';
    }
    if (!/^[A-Za-z0-9]/.test(trimmed) || !/[A-Za-z0-9]$/.test(trimmed)) {
      return 'Serial number must start and end with a letter or number';
    }
    if (/--/.test(trimmed)) {
      return 'Serial number cannot contain consecutive hyphens';
    }
    if (trimmed.length > 100) {
      return 'Serial number cannot exceed 100 characters';
    }
    const duplicate = existingAssets.some(
      (a) => a.serialNumber && a.serialNumber.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      return 'Serial Number already exists';
    }
    return '';
  }

  if (fieldName === 'purchaseDate') {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) {
      return '';
    }
    const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!ymdMatch) {
      return 'Please enter a valid purchase date';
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
      return 'Please enter a valid purchase date';
    }
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    if (parsed.getTime() > todayEnd.getTime()) {
      return 'Purchase date cannot be in the future';
    }
    return '';
  }

  return '';
};

const validateAllAssetFields = (data, existingAssets = []) => ({
  assetId: validateAssetField('assetId', data.assetId, existingAssets),
  assetName: validateAssetField('assetName', data.assetName, existingAssets),
  category: validateAssetField('category', data.category, existingAssets),
  condition: validateAssetField('condition', data.condition, existingAssets),
  brand: validateAssetField('brand', data.brand, existingAssets),
  deviceModel: validateAssetField('deviceModel', data.deviceModel, existingAssets),
  serialNumber: validateAssetField('serialNumber', data.serialNumber, existingAssets),
  purchaseDate: validateAssetField('purchaseDate', data.purchaseDate, existingAssets)
});

const AssetManagement = () => {
  const [assets, setAssets] = useState([]);
  const [stats, setStats] = useState({ total: 0, available: 0, assigned: 0, maintenance: 0, retired: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState('');
  const [employees, setEmployees] = useState([]);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [assetHistory, setAssetHistory] = useState([]);

  // Forms
  const [formData, setFormData] = useState(INITIAL_ADD_FORM_DATA);
  const [fieldErrors, setFieldErrors] = useState(EMPTY_ADD_FIELD_ERRORS);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [assignData, setAssignData] = useState({ employeeId: '', conditionAtAssignment: 'Good', notes: '' });
  const [returnData, setReturnData] = useState({ conditionAtReturn: 'Good', notes: '' });
  const [transferData, setTransferData] = useState({ newEmployeeId: '', condition: 'Good', notes: '' });
  const [maintenanceData, setMaintenanceData] = useState({ reason: '', notes: '' });

  const isSubmittingRef = useRef(false);
  const successTimerRef = useRef(null);

  const selectedEmployeeForAssign = employees.find(e => e._id === assignData.employeeId);
  const selectedEmployeeForTransfer = employees.find(e => e._id === transferData.newEmployeeId);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    fetchAssets();
    fetchStats();
    fetchEmployees();
  }, [categoryFilter, statusFilter]);

  useEffect(() => {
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

  const fetchAssets = async () => {
    try {
      const query = new URLSearchParams();
      if (categoryFilter) query.append('category', categoryFilter);
      if (statusFilter) query.append('status', statusFilter);
      if (searchTerm) query.append('search', searchTerm);

      const res = await fetch(`${API_BASE_URL}/api/assets?${query.toString()}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (res.ok) setAssets(data.data);
      else setError(data.message);
    } catch (err) {
      setError('Failed to fetch assets');
    } finally {
      setLoading(false);
    }
  };

  const fetchStats = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/assets/stats`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (res.ok) setStats(data.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchEmployees = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/employees`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (res.ok) {
        const empList = Array.isArray(data) ? data : data.data || [];
        setEmployees(empList.filter(e => e.status === 'Active'));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSearch = (e) => {
    if (e.key === 'Enter') {
      fetchAssets();
    }
  };

  const handleOpenAddModal = () => {
    setFormData(INITIAL_ADD_FORM_DATA);
    setFieldErrors(EMPTY_ADD_FIELD_ERRORS);
    setFormError('');
    setShowAddModal(true);
  };

  const handleCloseAddModal = () => {
    if (isSubmitting) return;
    setShowAddModal(false);
    setFieldErrors(EMPTY_ADD_FIELD_ERRORS);
    setFormError('');
  };

  const handleAddFieldChange = (name, rawValue) => {
    let value = rawValue;
    if (name === 'assetName' || name === 'brand' || name === 'deviceModel') {
      value = rawValue.replace(/ {2,}/g, ' ');
    }

    setFormData((prev) => ({ ...prev, [name]: value }));
    setFormError('');

    const nextErr = validateAssetField(name, value, assets);
    setFieldErrors((prev) => ({ ...prev, [name]: nextErr }));
  };

  const handleAddFieldBlur = (name) => {
    let value = formData[name] ?? '';
    if (name === 'assetId' || name === 'serialNumber') {
      value = value.trim();
      setFormData((prev) => ({ ...prev, [name]: value }));
    } else if (name === 'assetName' || name === 'brand' || name === 'deviceModel') {
      value = normalizeSingleLineSpaces(value);
      setFormData((prev) => ({ ...prev, [name]: value }));
    }

    const nextErr = validateAssetField(name, value, assets);
    setFieldErrors((prev) => ({ ...prev, [name]: nextErr }));
  };

  const isAddFormValid = Object.values(validateAllAssetFields(formData, assets)).every((err) => !err);

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSubmitting) return;

    const normalizedFormData = {
      assetId: (formData.assetId || '').trim(),
      assetName: normalizeSingleLineSpaces(formData.assetName || ''),
      category: formData.category || '',
      condition: formData.condition || '',
      brand: normalizeSingleLineSpaces(formData.brand || ''),
      deviceModel: normalizeSingleLineSpaces(formData.deviceModel || ''),
      serialNumber: (formData.serialNumber || '').trim(),
      purchaseDate: (formData.purchaseDate || '').trim()
    };

    const nextErrors = validateAllAssetFields(normalizedFormData, assets);
    setFieldErrors(nextErrors);

    if (Object.values(nextErrors).some(Boolean)) {
      setFormError('Please fix the highlighted validation errors before saving.');
      return;
    }

    const payload = {
      assetId: normalizedFormData.assetId,
      assetName: normalizedFormData.assetName,
      category: normalizedFormData.category,
      condition: normalizedFormData.condition
    };
    if (normalizedFormData.brand) payload.brand = normalizedFormData.brand;
    if (normalizedFormData.deviceModel) payload.deviceModel = normalizedFormData.deviceModel;
    if (normalizedFormData.serialNumber) payload.serialNumber = normalizedFormData.serialNumber;
    if (normalizedFormData.purchaseDate) payload.purchaseDate = normalizedFormData.purchaseDate;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setFormError('');

    try {
      const res = await fetch(`${API_BASE_URL}/api/assets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setShowAddModal(false);
        setFormData(INITIAL_ADD_FORM_DATA);
        setFieldErrors(EMPTY_ADD_FIELD_ERRORS);
        showSuccess(data.message || 'Asset added successfully');
        fetchAssets();
        fetchStats();
      } else {
        if (data.errors && typeof data.errors === 'object') {
          setFieldErrors((prev) => ({ ...prev, ...data.errors }));
        }
        setFormError(data.message || 'Error creating asset');
      }
    } catch {
      setFormError('Error creating asset. Please try again.');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE_URL}/api/assets/${selectedAsset._id}/assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(assignData)
      });
      if (res.ok) {
        setShowAssignModal(false);
        fetchAssets();
        fetchStats();
        setAssignData({ employeeId: '', conditionAtAssignment: 'Good', notes: '' });
      } else {
        const data = await res.json();
        alert(data.message);
      }
    } catch (err) {
      alert('Error assigning asset');
    }
  };

  const handleReturn = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE_URL}/api/assets/${selectedAsset._id}/return`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(returnData)
      });
      if (res.ok) {
        setShowReturnModal(false);
        fetchAssets();
        fetchStats();
        setReturnData({ conditionAtReturn: 'Good', notes: '' });
      } else {
        const data = await res.json();
        alert(data.message);
      }
    } catch (err) {
      alert('Error returning asset');
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE_URL}/api/assets/${selectedAsset._id}/transfer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify(transferData)
      });
      if (res.ok) {
        setShowTransferModal(false);
        fetchAssets();
        fetchStats();
        setTransferData({ newEmployeeId: '', condition: 'Good', notes: '' });
      } else {
        const data = await res.json();
        alert(data.message);
      }
    } catch (err) {
      alert('Error transferring asset');
    }
  };

  const handleMaintenance = async (e) => {
    e.preventDefault();
    try {
      const isAvailable = selectedAsset.status === 'Under Maintenance';
      const res = await fetch(`${API_BASE_URL}/api/assets/${selectedAsset._id}/maintenance`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify({ ...maintenanceData, status: isAvailable ? 'Available' : 'Under Maintenance' })
      });
      if (res.ok) {
        setShowMaintenanceModal(false);
        fetchAssets();
        fetchStats();
        setMaintenanceData({ reason: '', notes: '' });
      } else {
        const data = await res.json();
        alert(data.message);
      }
    } catch (err) {
      alert('Error updating maintenance status');
    }
  };

  const handleRetire = async (assetId) => {
    if (!window.confirm('Are you sure you want to retire this asset? This cannot be undone.')) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/assets/${assetId}/retire`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify({ reason: 'Retired by Admin' })
      });
      if (res.ok) {
        fetchAssets();
        fetchStats();
      } else {
        const data = await res.json();
        alert(data.message);
      }
    } catch (err) {
      alert('Error retiring asset');
    }
  };

  const viewHistory = async (asset) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/assets/${asset._id}/history`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (res.ok) {
        setAssetHistory(data.data);
        setSelectedAsset(asset);
        setShowHistoryModal(true);
      }
    } catch (err) {
      alert('Failed to fetch history');
    }
  };

  const getConditionBadge = (condition) => {
    const map = {
      'New': 'badge-new',
      'Good': 'badge-good',
      'Fair': 'badge-fair',
      'Damaged': 'badge-damaged'
    };
    return map[condition] || 'badge-good';
  };

  const getStatusBadge = (status) => {
    const map = {
      'Available': 'badge-available',
      'Assigned': 'badge-assigned',
      'Under Maintenance': 'badge-maintenance',
      'Retired': 'badge-retired'
    };
    return map[status] || 'badge-available';
  };

  const categories = ALLOWED_ASSET_CATEGORIES;

  return (
    <div className="asset-container">
      <div className="asset-header">
        <h2>Asset Management</h2>
        <button className="asset-add-btn" onClick={handleOpenAddModal}>
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          Add Asset
        </button>
      </div>

      {successMessage && (
        <div className="asset-success-banner" role="status">
          {successMessage}
        </div>
      )}

      <div className="asset-stats-grid">
        <div className="asset-stat-card">
          <div className="asset-stat-icon" style={{background: '#f3f4f6', color: '#374151'}}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>
          </div>
          <div className="asset-stat-info">
            <h3>Total Assets</h3>
            <p className="asset-stat-value">{stats.total}</p>
          </div>
        </div>
        <div className="asset-stat-card">
          <div className="asset-stat-icon" style={{background: '#dcfce7', color: '#166534'}}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
          </div>
          <div className="asset-stat-info">
            <h3>Available</h3>
            <p className="asset-stat-value">{stats.available}</p>
          </div>
        </div>
        <div className="asset-stat-card">
          <div className="asset-stat-icon" style={{background: '#dbeafe', color: '#1e40af'}}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
          </div>
          <div className="asset-stat-info">
            <h3>Assigned</h3>
            <p className="asset-stat-value">{stats.assigned}</p>
          </div>
        </div>
        <div className="asset-stat-card">
          <div className="asset-stat-icon" style={{background: '#fef3c7', color: '#92400e'}}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
          </div>
          <div className="asset-stat-info">
            <h3>Maintenance</h3>
            <p className="asset-stat-value">{stats.maintenance}</p>
          </div>
        </div>
        <div className="asset-stat-card">
          <div className="asset-stat-icon" style={{background: '#fee2e2', color: '#991b1b'}}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
          </div>
          <div className="asset-stat-info">
            <h3>Retired</h3>
            <p className="asset-stat-value">{stats.retired}</p>
          </div>
        </div>
      </div>

      <div className="asset-controls">
        <div className="asset-search">
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
          <input 
            type="text" 
            placeholder="Search by ID, name, serial..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={handleSearch}
          />
        </div>
        <select className="asset-filter" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">All Categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="asset-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="Available">Available</option>
          <option value="Assigned">Assigned</option>
          <option value="Under Maintenance">Maintenance</option>
          <option value="Retired">Retired</option>
        </select>
      </div>

      <div className="asset-table-container">
        <table className="asset-table">
          <thead>
            <tr>
              <th>Asset ID</th>
              <th>Name</th>
              <th>Category</th>
              <th>Assigned To</th>
              <th>Condition</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="7" style={{textAlign: 'center'}}>Loading...</td></tr>
            ) : assets.length === 0 ? (
              <tr><td colSpan="7" style={{textAlign: 'center'}}>No assets found.</td></tr>
            ) : (
              assets.map(asset => (
                <tr key={asset._id}>
                  <td style={{fontWeight: '500'}}>{asset.assetId}</td>
                  <td>{asset.assetName}</td>
                  <td>{asset.category}</td>
                  <td>
                    {asset.assignedTo ? (
                      <div>
                        {asset.assignedTo.firstName} {asset.assignedTo.lastName}
                        <div style={{fontSize: '0.75rem', color: '#6b7280'}}>{asset.assignedTo.employeeCode}</div>
                      </div>
                    ) : (
                      <span style={{color: '#9ca3af'}}>-</span>
                    )}
                  </td>
                  <td><span className={`asset-badge ${getConditionBadge(asset.condition)}`}>{asset.condition}</span></td>
                  <td><span className={`asset-badge ${getStatusBadge(asset.status)}`}>{asset.status}</span></td>
                  <td>
                    <div className="asset-actions">
                      <button className="btn-secondary" style={{padding: '0.25rem 0.5rem', fontSize: '0.75rem', marginRight: '0.5rem'}} onClick={() => {
                        setSelectedAsset(asset);
                        if (asset.status === 'Available') setShowAssignModal(true);
                        else if (asset.status === 'Assigned') setShowTransferModal(true);
                      }} disabled={asset.status === 'Retired' || asset.status === 'Under Maintenance'}>
                        {asset.status === 'Available' ? 'Assign' : asset.status === 'Assigned' ? 'Transfer' : '-'}
                      </button>
                      <button className="btn-secondary" style={{padding: '0.25rem 0.5rem', fontSize: '0.75rem', marginRight: '0.5rem'}} onClick={() => {
                        setSelectedAsset(asset);
                        if (asset.status === 'Assigned') setShowReturnModal(true);
                        else viewHistory(asset);
                      }}>
                        {asset.status === 'Assigned' ? 'Return' : 'History'}
                      </button>
                      {asset.status !== 'Retired' && asset.status !== 'Assigned' && (
                        <button className="btn-secondary" style={{padding: '0.25rem 0.5rem', fontSize: '0.75rem', marginRight: '0.5rem'}} onClick={() => {
                          setSelectedAsset(asset);
                          if (asset.status === 'Under Maintenance') {
                             if(window.confirm('Mark as available again?')) {
                               handleMaintenance({preventDefault: ()=>{}});
                             }
                          } else {
                            setShowMaintenanceModal(true);
                          }
                        }}>
                           {asset.status === 'Under Maintenance' ? 'Make Avail' : 'Maintain'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add Asset Modal */}
      {showAddModal && (
        <div className="asset-modal-overlay">
          <div className="asset-modal">
            <div className="asset-modal-header">
              <h3>Add New Asset</h3>
              <button
                type="button"
                className="asset-modal-close"
                onClick={handleCloseAddModal}
                disabled={isSubmitting}
              >
                ✕
              </button>
            </div>
            <form noValidate onSubmit={handleAddSubmit}>
              <div className="asset-modal-body">
                {formError && (
                  <div className="asset-form-error" role="alert">
                    {formError}
                  </div>
                )}
                <div className="asset-form-row">
                  <div className="asset-form-group">
                    <label>Asset ID *</label>
                    <input
                      type="text"
                      className={`asset-form-control ${fieldErrors.assetId ? 'asset-input-error' : ''}`}
                      required
                      maxLength={30}
                      value={formData.assetId}
                      onChange={e => handleAddFieldChange('assetId', e.target.value)}
                      onBlur={() => handleAddFieldBlur('assetId')}
                    />
                    {fieldErrors.assetId && (
                      <span className="asset-field-error">{fieldErrors.assetId}</span>
                    )}
                  </div>
                  <div className="asset-form-group">
                    <label>Asset Name *</label>
                    <input
                      type="text"
                      className={`asset-form-control ${fieldErrors.assetName ? 'asset-input-error' : ''}`}
                      required
                      maxLength={100}
                      value={formData.assetName}
                      onChange={e => handleAddFieldChange('assetName', e.target.value)}
                      onBlur={() => handleAddFieldBlur('assetName')}
                    />
                    {fieldErrors.assetName && (
                      <span className="asset-field-error">{fieldErrors.assetName}</span>
                    )}
                  </div>
                </div>
                <div className="asset-form-row">
                  <div className="asset-form-group">
                    <label>Category *</label>
                    <select
                      className={`asset-form-control ${fieldErrors.category ? 'asset-input-error' : ''}`}
                      required
                      value={formData.category}
                      onChange={e => handleAddFieldChange('category', e.target.value)}
                      onBlur={() => handleAddFieldBlur('category')}
                    >
                      <option value="">Select...</option>
                      {categories.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    {fieldErrors.category && (
                      <span className="asset-field-error">{fieldErrors.category}</span>
                    )}
                  </div>
                  <div className="asset-form-group">
                    <label>Condition *</label>
                    <select
                      className={`asset-form-control ${fieldErrors.condition ? 'asset-input-error' : ''}`}
                      required
                      value={formData.condition}
                      onChange={e => handleAddFieldChange('condition', e.target.value)}
                      onBlur={() => handleAddFieldBlur('condition')}
                    >
                      <option value="New">New</option>
                      <option value="Good">Good</option>
                      <option value="Fair">Fair</option>
                      <option value="Damaged">Damaged</option>
                    </select>
                    {fieldErrors.condition && (
                      <span className="asset-field-error">{fieldErrors.condition}</span>
                    )}
                  </div>
                </div>
                <div className="asset-form-row">
                  <div className="asset-form-group">
                    <label>Brand</label>
                    <input
                      type="text"
                      className={`asset-form-control ${fieldErrors.brand ? 'asset-input-error' : ''}`}
                      maxLength={100}
                      value={formData.brand}
                      onChange={e => handleAddFieldChange('brand', e.target.value)}
                      onBlur={() => handleAddFieldBlur('brand')}
                    />
                    {fieldErrors.brand && (
                      <span className="asset-field-error">{fieldErrors.brand}</span>
                    )}
                  </div>
                  <div className="asset-form-group">
                    <label>Model</label>
                    <input
                      type="text"
                      className={`asset-form-control ${fieldErrors.deviceModel ? 'asset-input-error' : ''}`}
                      maxLength={100}
                      value={formData.deviceModel}
                      onChange={e => handleAddFieldChange('deviceModel', e.target.value)}
                      onBlur={() => handleAddFieldBlur('deviceModel')}
                    />
                    {fieldErrors.deviceModel && (
                      <span className="asset-field-error">{fieldErrors.deviceModel}</span>
                    )}
                  </div>
                </div>
                <div className="asset-form-row">
                  <div className="asset-form-group">
                    <label>Serial Number</label>
                    <input
                      type="text"
                      className={`asset-form-control ${fieldErrors.serialNumber ? 'asset-input-error' : ''}`}
                      maxLength={100}
                      value={formData.serialNumber}
                      onChange={e => handleAddFieldChange('serialNumber', e.target.value)}
                      onBlur={() => handleAddFieldBlur('serialNumber')}
                    />
                    {fieldErrors.serialNumber && (
                      <span className="asset-field-error">{fieldErrors.serialNumber}</span>
                    )}
                  </div>
                  <div className="asset-form-group">
                    <label>Purchase Date</label>
                    <input
                      type="date"
                      max={getTodayDateString()}
                      className={`asset-form-control ${fieldErrors.purchaseDate ? 'asset-input-error' : ''}`}
                      value={formData.purchaseDate}
                      onChange={e => handleAddFieldChange('purchaseDate', e.target.value)}
                      onBlur={() => handleAddFieldBlur('purchaseDate')}
                    />
                    {fieldErrors.purchaseDate && (
                      <span className="asset-field-error">{fieldErrors.purchaseDate}</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="asset-modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleCloseAddModal}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={isSubmitting || !isAddFormValid}
                >
                  {isSubmitting ? 'Saving...' : 'Save Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Modal */}
      {showAssignModal && selectedAsset && (
        <div className="asset-modal-overlay">
          <div className="asset-modal">
            <div className="asset-modal-header">
              <h3>Assign Asset: {selectedAsset.assetName}</h3>
              <button className="asset-modal-close" onClick={() => setShowAssignModal(false)}>✕</button>
            </div>
            <form onSubmit={handleAssign}>
              <div className="asset-modal-body">
                <div className="asset-form-group">
                  <label>Select Employee *</label>
                  <select className="asset-form-control" required value={assignData.employeeId} onChange={e => setAssignData({...assignData, employeeId: e.target.value})}>
                    <option value="">Select Employee...</option>
                    {employees.map(emp => (
                      <option key={emp._id} value={emp._id}>{emp.firstName} {emp.lastName} ({emp.employeeCode})</option>
                    ))}
                  </select>
                </div>
                {selectedEmployeeForAssign && (
                  <div style={{ background: '#f9fafb', padding: '1rem', borderRadius: '6px', marginBottom: '1rem', fontSize: '0.875rem', border: '1px solid #e5e7eb' }}>
                    <div style={{ marginBottom: '0.25rem' }}><strong>Employee ID:</strong> {selectedEmployeeForAssign.employeeCode || '-'}</div>
                    <div style={{ marginBottom: '0.25rem' }}><strong>Department:</strong> {selectedEmployeeForAssign.departmentName || '-'}</div>
                    <div><strong>Designation:</strong> {selectedEmployeeForAssign.designationName || '-'}</div>
                  </div>
                )}
                <div className="asset-form-group">
                  <label>Condition at Assignment</label>
                  <select className="asset-form-control" value={assignData.conditionAtAssignment} onChange={e => setAssignData({...assignData, conditionAtAssignment: e.target.value})}>
                    <option value="New">New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                  </select>
                </div>
                <div className="asset-form-group">
                  <label>Notes</label>
                  <textarea className="asset-form-control" rows="3" value={assignData.notes} onChange={e => setAssignData({...assignData, notes: e.target.value})}></textarea>
                </div>
              </div>
              <div className="asset-modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowAssignModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Assign Asset</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Return Modal */}
      {showReturnModal && selectedAsset && (
        <div className="asset-modal-overlay">
          <div className="asset-modal">
            <div className="asset-modal-header">
              <h3>Return Asset: {selectedAsset.assetName}</h3>
              <button className="asset-modal-close" onClick={() => setShowReturnModal(false)}>✕</button>
            </div>
            <form onSubmit={handleReturn}>
              <div className="asset-modal-body">
                <p>Currently assigned to: <strong>{selectedAsset.assignedTo?.firstName} {selectedAsset.assignedTo?.lastName}</strong></p>
                <div className="asset-form-group">
                  <label>Condition at Return</label>
                  <select className="asset-form-control" value={returnData.conditionAtReturn} onChange={e => setReturnData({...returnData, conditionAtReturn: e.target.value})}>
                    <option value="New">New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                  </select>
                </div>
                <div className="asset-form-group">
                  <label>Return Notes</label>
                  <textarea className="asset-form-control" rows="3" value={returnData.notes} onChange={e => setReturnData({...returnData, notes: e.target.value})}></textarea>
                </div>
              </div>
              <div className="asset-modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowReturnModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Confirm Return</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {showTransferModal && selectedAsset && (
        <div className="asset-modal-overlay">
          <div className="asset-modal">
            <div className="asset-modal-header">
              <h3>Transfer Asset: {selectedAsset.assetName}</h3>
              <button className="asset-modal-close" onClick={() => setShowTransferModal(false)}>✕</button>
            </div>
            <form onSubmit={handleTransfer}>
              <div className="asset-modal-body">
                <p>Currently assigned to: <strong>{selectedAsset.assignedTo?.firstName} {selectedAsset.assignedTo?.lastName}</strong></p>
                <div className="asset-form-group">
                  <label>Transfer To Employee *</label>
                  <select className="asset-form-control" required value={transferData.newEmployeeId} onChange={e => setTransferData({...transferData, newEmployeeId: e.target.value})}>
                    <option value="">Select Employee...</option>
                    {employees.filter(e => e._id !== selectedAsset.assignedTo?._id).map(emp => (
                      <option key={emp._id} value={emp._id}>{emp.firstName} {emp.lastName} ({emp.employeeCode})</option>
                    ))}
                  </select>
                </div>
                {selectedEmployeeForTransfer && (
                  <div style={{ background: '#f9fafb', padding: '1rem', borderRadius: '6px', marginBottom: '1rem', fontSize: '0.875rem', border: '1px solid #e5e7eb' }}>
                    <div style={{ marginBottom: '0.25rem' }}><strong>Employee ID:</strong> {selectedEmployeeForTransfer.employeeCode || '-'}</div>
                    <div style={{ marginBottom: '0.25rem' }}><strong>Department:</strong> {selectedEmployeeForTransfer.departmentName || '-'}</div>
                    <div><strong>Designation:</strong> {selectedEmployeeForTransfer.designationName || '-'}</div>
                  </div>
                )}
                <div className="asset-form-group">
                  <label>Condition at Transfer</label>
                  <select className="asset-form-control" value={transferData.condition} onChange={e => setTransferData({...transferData, condition: e.target.value})}>
                    <option value="New">New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                  </select>
                </div>
                <div className="asset-form-group">
                  <label>Transfer Notes</label>
                  <textarea className="asset-form-control" rows="3" value={transferData.notes} onChange={e => setTransferData({...transferData, notes: e.target.value})}></textarea>
                </div>
              </div>
              <div className="asset-modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowTransferModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Confirm Transfer</button>
              </div>
            </form>
          </div>
        </div>
      )}
      
      {/* Maintenance Modal */}
      {showMaintenanceModal && selectedAsset && (
        <div className="asset-modal-overlay">
          <div className="asset-modal">
            <div className="asset-modal-header">
              <h3>Mark Asset Under Maintenance</h3>
              <button className="asset-modal-close" onClick={() => setShowMaintenanceModal(false)}>✕</button>
            </div>
            <form onSubmit={handleMaintenance}>
              <div className="asset-modal-body">
                <div className="asset-form-group">
                  <label>Reason</label>
                  <input type="text" className="asset-form-control" value={maintenanceData.reason} onChange={e => setMaintenanceData({...maintenanceData, reason: e.target.value})} />
                </div>
                <div className="asset-form-group">
                  <label>Notes</label>
                  <textarea className="asset-form-control" rows="3" value={maintenanceData.notes} onChange={e => setMaintenanceData({...maintenanceData, notes: e.target.value})}></textarea>
                </div>
              </div>
              <div className="asset-modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowMaintenanceModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Confirm</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Modal */}
      {showHistoryModal && selectedAsset && (
        <div className="asset-modal-overlay">
          <div className="asset-modal">
            <div className="asset-modal-header">
              <h3>History: {selectedAsset.assetName} ({selectedAsset.assetId})</h3>
              <button className="asset-modal-close" onClick={() => setShowHistoryModal(false)}>✕</button>
            </div>
            <div className="asset-modal-body">
              {assetHistory.length === 0 ? (
                <p>No history available for this asset.</p>
              ) : (
                <div style={{display: 'flex', flexDirection: 'column', gap: '1rem'}}>
                  {assetHistory.map(record => (
                    <div key={record._id} style={{padding: '1rem', border: '1px solid #e5e7eb', borderRadius: '6px'}}>
                      <div style={{display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem'}}>
                        <strong>{record.action}</strong>
                        <span style={{fontSize: '0.875rem', color: '#6b7280'}}>{new Date(record.createdAt).toLocaleDateString()}</span>
                      </div>
                      {record.employeeId && (
                        <p style={{margin: '0 0 0.5rem 0', fontSize: '0.875rem'}}>
                          Employee: {record.employeeId.firstName} {record.employeeId.lastName}
                        </p>
                      )}
                      <p style={{margin: '0 0 0.5rem 0', fontSize: '0.875rem'}}>
                        Condition: {record.conditionAtAssignment || record.conditionAtReturn || '-'}
                      </p>
                      {record.notes && (
                        <p style={{margin: '0', fontSize: '0.875rem', color: '#374151', background: '#f9fafb', padding: '0.5rem', borderRadius: '4px'}}>
                          {record.notes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="asset-modal-footer">
              <button type="button" className="btn-secondary" onClick={() => setShowHistoryModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AssetManagement;
