import React, { useState, useEffect, useRef } from 'react';
import './RoomManagement.css';
import { API_BASE_URL } from '../../config/api';

const ALLOWED_ROOM_TYPES = ['Team / Conference', 'Client', 'General'];
const ALLOWED_ROOM_STATUSES = ['Active', 'Inactive'];
const MAX_ROOM_CAPACITY = 500;

const EMPTY_FIELD_ERRORS = {
  name: '',
  type: '',
  capacity: '',
  location: '',
  status: ''
};

const hasMeaningfulRoomWords = (text) => {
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

const RoomManagement = () => {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pageError, setPageError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingRoom, setEditingRoom] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState(EMPTY_FIELD_ERRORS);
  const [capacityBadInput, setCapacityBadInput] = useState(false);

  const isSubmittingRef = useRef(false);
  const successTimerRef = useRef(null);
  
  const [formData, setFormData] = useState({
    name: '',
    type: 'Team / Conference',
    capacity: '4',
    location: '',
    status: 'Active'
  });

  useEffect(() => {
    fetchRooms();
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

  const fetchRooms = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/rooms/admin/all-rooms`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (res.ok) {
        setRooms(data.data);
        setPageError('');
      } else {
        setPageError(data.error || 'Failed to load rooms');
      }
    } catch (err) {
      setPageError('Network Error');
    } finally {
      setLoading(false);
    }
  };

  const validateField = (fieldName, value, badCap = capacityBadInput) => {
    if (fieldName === 'name') {
      const raw = typeof value === 'string' ? value : '';
      if (raw.trim().length === 0) {
        return raw.length > 0
          ? 'Room name cannot be empty or contain only spaces'
          : 'Room name is required';
      }

      const normalized = raw.trim().replace(/\s+/g, ' ');
      if (!/^[A-Za-z0-9 -]+$/.test(normalized)) {
        return 'Room name can only contain letters, numbers, spaces, and hyphens';
      }
      if (!/[A-Za-z]/.test(normalized)) {
        return /^\d+$/.test(normalized)
          ? 'Room name cannot contain numbers only; it must include at least one letter'
          : 'Room name must contain at least one alphabetic character';
      }
      if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9]$/.test(normalized)) {
        return 'Room name must start and end with a letter or number';
      }
      if (/-\s*-/.test(normalized)) {
        return 'Room name cannot contain consecutive hyphens';
      }
      if (/([A-Za-z])\1{2,}/i.test(normalized)) {
        return 'Room name must contain meaningful text without repeated random characters';
      }
      if (!hasMeaningfulRoomWords(normalized)) {
        return 'Room name must contain meaningful text';
      }
      if (normalized.length < 2) {
        return 'Room name must be at least 2 characters';
      }
      if (normalized.length > 100) {
        return 'Room name cannot exceed 100 characters';
      }

      const isDuplicate = rooms.some(
        (r) =>
          (!editingRoom || r._id !== editingRoom._id) &&
          (r.name || '').trim().toLowerCase() === normalized.toLowerCase()
      );
      if (isDuplicate) {
        return 'A room with this name already exists';
      }
      return '';
    }

    if (fieldName === 'type') {
      if (!value || !ALLOWED_ROOM_TYPES.includes(value)) {
        return 'Please select a valid room type';
      }
      return '';
    }

    if (fieldName === 'capacity') {
      if (badCap) {
        return 'Capacity must be a positive whole number';
      }
      const raw = value === undefined || value === null ? '' : String(value);
      const trimmed = raw.trim();
      if (!trimmed) {
        return 'Capacity is required';
      }
      if (!/^\d+$/.test(trimmed)) {
        return 'Capacity must be a positive whole number (no negatives, decimals, letters, or special characters)';
      }
      const num = Number(trimmed);
      if (num < 1) {
        return 'Capacity must be at least 1';
      }
      if (num > MAX_ROOM_CAPACITY) {
        return `Capacity cannot exceed ${MAX_ROOM_CAPACITY}`;
      }
      return '';
    }

    if (fieldName === 'location') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') return '';
      if (raw.trim().length === 0) {
        return 'Location cannot contain only spaces';
      }
      const normalized = raw.trim().replace(/\s+/g, ' ');
      if (!/^[A-Za-z0-9 ,-]+$/.test(normalized)) {
        return 'Location can only contain letters, numbers, spaces, commas, and hyphens';
      }
      if (!/[A-Za-z]/.test(normalized)) {
        return /^\d+$/.test(normalized)
          ? 'Location cannot contain numbers only; it must include meaningful text'
          : 'Location must contain at least one alphabetic character';
      }
      if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9]$/.test(normalized)) {
        return 'Location must start and end with a letter or number';
      }
      if (/[-,]\s*[-,]/.test(normalized)) {
        return 'Location cannot contain consecutive commas or hyphens';
      }
      if (/([A-Za-z])\1{2,}/i.test(normalized) || !hasMeaningfulRoomWords(normalized)) {
        return 'Location must contain meaningful text';
      }
      if (normalized.length > 150) {
        return 'Location cannot exceed 150 characters';
      }
      return '';
    }

    if (fieldName === 'status') {
      if (!ALLOWED_ROOM_STATUSES.includes(value)) {
        return 'Status must be Active or Inactive';
      }
      return '';
    }

    return '';
  };

  const validateAllFields = (dataToValidate, badCap = capacityBadInput) => ({
    name: validateField('name', dataToValidate.name, badCap),
    type: validateField('type', dataToValidate.type, badCap),
    capacity: validateField('capacity', dataToValidate.capacity, badCap),
    location: validateField('location', dataToValidate.location, badCap),
    status: validateField('status', dataToValidate.status, badCap)
  });

  const isFormValid =
    !capacityBadInput &&
    !Object.values(validateAllFields(formData, capacityBadInput)).some(Boolean);

  const handleOpenModal = (room = null) => {
    if (room) {
      setEditingRoom(room);
      setFormData({
        name: room.name,
        type: room.type,
        capacity: String(room.capacity),
        location: room.location || '',
        status: room.status
      });
    } else {
      setEditingRoom(null);
      setFormData({
        name: '',
        type: 'Team / Conference',
        capacity: '4',
        location: '',
        status: 'Active'
      });
    }
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setCapacityBadInput(false);
    setError(null);
    setSuccessMessage('');
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setFieldErrors(EMPTY_FIELD_ERRORS);
    setCapacityBadInput(false);
    setError(null);
  };

  const handleFieldChange = (fieldName, rawValue, badCap = false) => {
    let value = rawValue;
    if (fieldName === 'name' && typeof value === 'string') {
      value = value.replace(/\s{2,}/g, ' ');
    }

    if (fieldName === 'capacity') {
      setCapacityBadInput(badCap);
    }

    setFormData((prev) => ({ ...prev, [fieldName]: value }));
    if (error) setError(null);

    const liveErr = validateField(
      fieldName,
      value,
      fieldName === 'capacity' ? badCap : capacityBadInput
    );
    setFieldErrors((prev) => ({ ...prev, [fieldName]: liveErr }));
  };

  const handleFieldBlur = (fieldName) => {
    const currentValue = formData[fieldName];
    let nextValue = currentValue;

    if ((fieldName === 'name' || fieldName === 'location') && typeof currentValue === 'string' && currentValue.trim().length > 0) {
      nextValue = currentValue.trim().replace(/\s+/g, ' ');
      if (nextValue !== currentValue) {
        setFormData((prev) => ({ ...prev, [fieldName]: nextValue }));
      }
    }

    const blurErr = validateField(fieldName, nextValue, capacityBadInput);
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
      location:
        formData.location.trim().length > 0
          ? formData.location.trim().replace(/\s+/g, ' ')
          : formData.location,
      capacity: String(formData.capacity ?? '').trim()
    };

    setFormData(preparedData);
    setError(null);

    const errors = validateAllFields(preparedData, capacityBadInput);
    setFieldErrors(errors);

    if (capacityBadInput || Object.values(errors).some(Boolean)) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const url = editingRoom 
        ? `${API_BASE_URL}/api/rooms/room/${editingRoom._id}`
        : `${API_BASE_URL}/api/rooms/room`;
      
      const method = editingRoom ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify({
          ...preparedData,
          capacity: Number(preparedData.capacity)
        })
      });
      
      const data = await res.json();
      if (res.ok) {
        handleCloseModal();
        showSuccess(
          data.message ||
            (editingRoom ? 'Room updated successfully' : 'Room created successfully')
        );
        fetchRooms();
      } else {
        if (data.errors && typeof data.errors === 'object') {
          setFieldErrors((prev) => ({
            ...prev,
            name: data.errors.name || prev.name,
            type: data.errors.type || prev.type,
            capacity: data.errors.capacity || prev.capacity,
            location: data.errors.location || prev.location,
            status: data.errors.status || prev.status
          }));
          if (Object.keys(data.errors).length === 0) {
            setError(data.message || data.error || 'Operation failed');
          }
        } else {
          setError(data.message || data.error || 'Operation failed');
        }
      }
    } catch (err) {
      setError('Network Error');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const toggleStatus = async (id, currentStatus) => {
    const newStatus = currentStatus === 'Active' ? 'Inactive' : 'Active';
    try {
      const res = await fetch(`${API_BASE_URL}/api/rooms/room/${id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify({ status: newStatus })
      });
      
      if (res.ok) {
        fetchRooms();
      } else {
        const data = await res.json();
        alert(data.message || data.error || 'Failed to update status');
      }
    } catch (err) {
      alert('Network Error');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this room? If it has historical bookings, this will fail.")) return;
    
    try {
      const res = await fetch(`${API_BASE_URL}/api/rooms/room/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      
      if (res.ok) {
        fetchRooms();
      } else {
        const data = await res.json();
        alert(data.message || data.error || 'Failed to delete room');
      }
    } catch (err) {
      alert('Network Error');
    }
  };

  if (loading) return <div className="rm-container">Loading room management...</div>;

  return (
    <div className="rm-container">
      <div className="rm-header">
        <div>
          <h1>Room Management</h1>
          <p>Manage office meeting rooms and capacities.</p>
        </div>
        <button className="rm-btn-primary" onClick={() => handleOpenModal()}>
          + Add Room
        </button>
      </div>

      {pageError && <div className="rm-error-text">{pageError}</div>}
      {successMessage && <div className="rm-success-text">{successMessage}</div>}

      <div className="rm-table-wrapper">
        <table className="rm-table">
          <thead>
            <tr>
              <th>Room Name</th>
              <th>Type</th>
              <th>Capacity</th>
              <th>Location</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rooms.map(room => (
              <tr key={room._id}>
                <td><strong>{room.name}</strong></td>
                <td>{room.type}</td>
                <td>{room.capacity}</td>
                <td>{room.location || '-'}</td>
                <td>
                  <div className={`rm-status-badge ${room.status.toLowerCase()}`}>
                    <div className="rm-status-dot"></div>
                    {room.status}
                  </div>
                </td>
                <td>
                  <div className="rm-actions">
                    <button className="rm-btn-action" onClick={() => handleOpenModal(room)}>Edit</button>
                    <button className="rm-btn-action" onClick={() => toggleStatus(room._id, room.status)}>
                      {room.status === 'Active' ? 'Deactivate' : 'Activate'}
                    </button>
                    <button className="rm-btn-action danger" onClick={() => handleDelete(room._id)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
            {rooms.length === 0 && (
              <tr>
                <td colSpan="6" style={{textAlign: 'center', padding: '2rem'}}>No rooms configured yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="rm-modal-overlay">
          <div className="rm-modal">
            <h2>{editingRoom ? 'Edit Room' : 'Add Room'}</h2>
            {error && <div className="rm-error-text">{error}</div>}
            
            <form onSubmit={handleSubmit} noValidate>
              <div className="rm-form-group">
                <label>Room Name *</label>
                <input 
                  type="text" 
                  className="rm-form-control"
                  value={formData.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  onBlur={() => handleFieldBlur('name')}
                  aria-invalid={Boolean(fieldErrors.name)}
                />
                {fieldErrors.name && <span className="rm-field-error">{fieldErrors.name}</span>}
              </div>

              <div className="rm-form-group">
                <label>Room Type *</label>
                <select 
                  className="rm-form-control"
                  value={formData.type}
                  onChange={(e) => handleFieldChange('type', e.target.value)}
                  onBlur={() => handleFieldBlur('type')}
                  aria-invalid={Boolean(fieldErrors.type)}
                >
                  <option value="Team / Conference">Team / Conference</option>
                  <option value="Client">Client</option>
                  <option value="General">General</option>
                </select>
                {fieldErrors.type && <span className="rm-field-error">{fieldErrors.type}</span>}
              </div>

              <div className="rm-form-group">
                <label>Capacity *</label>
                <input 
                  type="number" 
                  className="rm-form-control"
                  value={formData.capacity}
                  onChange={(e) => handleFieldChange('capacity', e.target.value, Boolean(e.target.validity?.badInput))}
                  onBlur={() => handleFieldBlur('capacity')}
                  min="1"
                  max={MAX_ROOM_CAPACITY}
                  step="1"
                  aria-invalid={Boolean(fieldErrors.capacity)}
                />
                {fieldErrors.capacity && <span className="rm-field-error">{fieldErrors.capacity}</span>}
              </div>

              <div className="rm-form-group">
                <label>Location</label>
                <input 
                  type="text" 
                  className="rm-form-control"
                  value={formData.location}
                  onChange={(e) => handleFieldChange('location', e.target.value)}
                  onBlur={() => handleFieldBlur('location')}
                  placeholder="Optional"
                  aria-invalid={Boolean(fieldErrors.location)}
                />
                {fieldErrors.location && <span className="rm-field-error">{fieldErrors.location}</span>}
              </div>

              <div className="rm-form-group">
                <label>Status</label>
                <select 
                  className="rm-form-control"
                  value={formData.status}
                  onChange={(e) => handleFieldChange('status', e.target.value)}
                  onBlur={() => handleFieldBlur('status')}
                  aria-invalid={Boolean(fieldErrors.status)}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
                {fieldErrors.status && <span className="rm-field-error">{fieldErrors.status}</span>}
              </div>

              <div className="rm-modal-actions">
                <button type="button" className="rm-btn-secondary" onClick={handleCloseModal}>Cancel</button>
                <button type="submit" className="rm-btn-primary" disabled={isSubmitting || !isFormValid}>
                  {isSubmitting ? 'Saving...' : (editingRoom ? 'Save Changes' : 'Save Room')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoomManagement;
