import React, { useState, useEffect, useRef } from 'react';
import { eventService } from '../../utils/eventService';
import './EventManagement.css';
import { API_BASE_URL } from '../../config/api';

const ALLOWED_CATEGORIES = [
  'Company Event',
  'Meeting',
  'Training',
  'Workshop',
  'Holiday',
  'Birthday',
  'Work Anniversary',
  'Other'
];

const ALLOWED_AUDIENCES = [
  'All Internal Users',
  'All Employees',
  'Employees',
  'Managers',
  'HR Admins'
];

const EMPTY_CREATE_DATA = {
  title: '',
  description: '',
  category: 'Company Event',
  eventDate: '',
  startTime: '',
  endTime: '',
  location: '',
  meetingLink: '',
  targetAudience: 'All Internal Users',
  suggestedTalents: '',
  maxParticipants: '',
  registrationDeadline: '',
};

const EMPTY_CREATE_ERRORS = {
  title: '',
  description: '',
  category: '',
  targetAudience: '',
  eventDate: '',
  startTime: '',
  endTime: '',
  location: '',
  meetingLink: '',
  maxParticipants: '',
  registrationDeadline: '',
  suggestedTalents: '',
};

const hasValidAlphabeticWord = (text) => {
  const words = text.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.some(
    (w) =>
      /^[A-Za-z]{2,}$/.test(w) &&
      /[aeiouyAEIOUY]/.test(w) &&
      !/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w)
  );
};

const EventManagement = ({ user, viewType }) => {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState('');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState(EMPTY_CREATE_DATA);
  const [createFieldErrors, setCreateFieldErrors] = useState(EMPTY_CREATE_ERRORS);
  const [createSubmitError, setCreateSubmitError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [maxParticipantsBadInput, setMaxParticipantsBadInput] = useState(false);

  const isCreatingRef = useRef(false);
  const successTimerRef = useRef(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editEventId, setEditEventId] = useState(null);
  const [editFormData, setEditFormData] = useState({});
  const [editMatchingEmployees, setEditMatchingEmployees] = useState([]);

  const [showPostponeModal, setShowPostponeModal] = useState(false);
  const [postponeEventId, setPostponeEventId] = useState(null);
  const [postponeData, setPostponeData] = useState({
    newDate: '',
    reason: ''
  });

  const [matchingTalentModal, setMatchingTalentModal] = useState({ isOpen: false, eventId: null, employees: [], eventTitle: '' });
  const [selectedForInvite, setSelectedForInvite] = useState([]);

  const isEditor = viewType === 'HRAdmin' || viewType === 'SuperAdmin';

  const getTodayDateString = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const todayDateStr = getTodayDateString();

  useEffect(() => {
    fetchEvents();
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

  const validateCreateField = (name, value, currentData = formData, todayStr = getTodayDateString()) => {
    if (name === 'title') {
      const raw = typeof value === 'string' ? value : '';
      if (raw.trim().length === 0) {
        return raw.length > 0
          ? 'Event Title cannot be empty or contain only spaces'
          : 'Event Title is required';
      }
      const normalized = raw.trim().replace(/\s+/g, ' ');
      if (!/^[A-Za-z0-9 ,.:;'"()&/!?-]+$/.test(normalized)) {
        return 'Event Title can only contain letters, numbers, spaces, and standard punctuation';
      }
      if (!/[A-Za-z]/.test(normalized)) {
        return /^\d+$/.test(normalized)
          ? 'Event Title cannot contain numbers only; it must include at least one letter'
          : 'Event Title must contain at least one alphabetic character';
      }
      if (!/^[A-Za-z0-9]/.test(normalized) || /[-,:;&/]$/.test(normalized)) {
        return 'Event Title must start with a letter or number and cannot end with trailing punctuation';
      }
      if (/([.,:;'"()&/!?-])\1+/.test(normalized) || /-\s*-/.test(normalized)) {
        return 'Event Title cannot contain repeated or consecutive punctuation';
      }
      if (/([A-Za-z])\1{2,}/i.test(normalized)) {
        return 'Event Title must contain meaningful text without repeated random characters';
      }
      if (!hasValidAlphabeticWord(normalized)) {
        return 'Event Title must contain at least one valid word with alphabetic characters';
      }
      if (normalized.length < 3) {
        return 'Event Title must be at least 3 characters';
      }
      if (normalized.length > 100) {
        return 'Event Title cannot exceed 100 characters';
      }
      const isDuplicate = events.some(
        (evt) =>
          evt.status !== 'Cancelled' &&
          evt.status !== 'Completed' &&
          (evt.title || '').trim().toLowerCase() === normalized.toLowerCase()
      );
      if (isDuplicate) {
        return 'An active or upcoming event with this title already exists';
      }
      return '';
    }

    if (name === 'description') {
      const raw = typeof value === 'string' ? value : '';
      if (raw.trim().length === 0) {
        return raw.length > 0
          ? 'Description cannot be empty or contain only spaces'
          : 'Description is required';
      }
      const normalized = raw
        .trim()
        .replace(/[^\S\r\n]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n');
      if (!/[A-Za-z]/.test(normalized)) {
        if (/^-?\d+(\.\d+)?$/.test(normalized)) {
          return 'Description cannot contain numbers only; it must include meaningful text';
        }
        if (!/[A-Za-z0-9]/.test(normalized)) {
          return 'Description cannot contain special characters alone; it must include meaningful text';
        }
        return 'Description must contain at least one alphabetic character';
      }
      if (!hasValidAlphabeticWord(normalized)) {
        return 'Description must contain at least one valid word';
      }
      if (normalized.length > 1000) {
        return 'Description cannot exceed 1000 characters';
      }
      return '';
    }

    if (name === 'category') {
      if (!value || !ALLOWED_CATEGORIES.includes(value)) {
        return 'Please select a valid category';
      }
      return '';
    }

    if (name === 'targetAudience') {
      if (!value || !ALLOWED_AUDIENCES.includes(value)) {
        return 'Please select a valid target audience';
      }
      return '';
    }

    if (name === 'eventDate') {
      if (!value) return 'Event Date is required';
      if (!isValidDateInput(value)) return 'Please select a valid Event Date';
      if (value < todayStr) return 'Event Date cannot be in the past';
      return '';
    }

    if (name === 'startTime') {
      if (!value) return '';
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
        return 'Invalid Start Time';
      }
      return '';
    }

    if (name === 'endTime') {
      if (!value) return '';
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
        return 'Invalid End Time';
      }
      if (currentData.startTime && value <= currentData.startTime) {
        return 'End Time must be later than Start Time';
      }
      return '';
    }

    if (name === 'location') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') return '';
      if (raw.trim().length === 0) {
        return 'Location cannot contain only spaces';
      }
      const normalized = raw.trim().replace(/\s+/g, ' ');
      if (!/[A-Za-z0-9]/.test(normalized)) {
        return 'Location cannot contain special characters alone';
      }
      if (normalized.length > 150) {
        return 'Location cannot exceed 150 characters';
      }
      return '';
    }

    if (name === 'meetingLink') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') return '';
      if (raw.trim().length === 0) {
        return 'Meeting Link cannot contain only spaces';
      }
      const trimmed = raw.trim();
      if (/\s/.test(trimmed)) {
        return 'Meeting Link cannot contain spaces';
      }
      try {
        const parsed = new URL(trimmed);
        const hasValidHost =
          Boolean(parsed.hostname) &&
          (parsed.hostname.includes('.') || parsed.hostname === 'localhost');
        if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !hasValidHost) {
          return 'Meeting Link must be a valid HTTP or HTTPS URL';
        }
        return '';
      } catch {
        return 'Meeting Link must be a valid HTTP or HTTPS URL';
      }
    }

    if (name === 'maxParticipants') {
      if (maxParticipantsBadInput) {
        return 'Maximum Participants must be a positive whole number';
      }
      const raw = value === undefined || value === null ? '' : String(value);
      if (raw === '') return '';
      const trimmed = raw.trim();
      if (!trimmed) {
        return 'Maximum Participants cannot contain only spaces';
      }
      if (!/^[1-9]\d*$/.test(trimmed)) {
        return 'Maximum Participants must be a positive whole number (no zero, negatives, decimals, or special characters)';
      }
      return '';
    }

    if (name === 'registrationDeadline') {
      if (!value) return '';
      if (!isValidDateInput(value)) return 'Please select a valid Registration Deadline';
      if (value < todayStr) return 'Registration Deadline cannot be in the past';
      if (currentData.eventDate && isValidDateInput(currentData.eventDate) && value > currentData.eventDate) {
        return 'Registration Deadline cannot be later than the Event Date';
      }
      return '';
    }

    if (name === 'suggestedTalents') {
      const raw = typeof value === 'string' ? value : '';
      if (raw === '') return '';
      if (raw.trim().length === 0) {
        return 'Suggested Talents cannot contain only spaces';
      }
      const items = raw.split(',');
      const seen = new Set();
      for (const item of items) {
        const cleaned = item.trim().replace(/\s+/g, ' ');
        if (!cleaned) {
          return 'Suggested Talents cannot contain empty entries (remove extra commas)';
        }
        if (!/^[A-Za-z0-9 .+#/-]+$/.test(cleaned)) {
          return `Invalid talent "${cleaned}": unsupported symbols are not allowed`;
        }
        if (!/[A-Za-z]/.test(cleaned) || !hasValidAlphabeticWord(cleaned)) {
          return `Invalid talent "${cleaned}": must be a meaningful talent name`;
        }
        const key = cleaned.toLowerCase();
        if (seen.has(key)) {
          return `Duplicate talent "${cleaned}" is not allowed`;
        }
        seen.add(key);
      }
      return '';
    }

    return '';
  };

  const validateAllCreateFields = (dataToValidate, todayStr = getTodayDateString()) => ({
    title: validateCreateField('title', dataToValidate.title, dataToValidate, todayStr),
    description: validateCreateField('description', dataToValidate.description, dataToValidate, todayStr),
    category: validateCreateField('category', dataToValidate.category, dataToValidate, todayStr),
    targetAudience: validateCreateField('targetAudience', dataToValidate.targetAudience, dataToValidate, todayStr),
    eventDate: validateCreateField('eventDate', dataToValidate.eventDate, dataToValidate, todayStr),
    startTime: validateCreateField('startTime', dataToValidate.startTime, dataToValidate, todayStr),
    endTime: validateCreateField('endTime', dataToValidate.endTime, dataToValidate, todayStr),
    location: validateCreateField('location', dataToValidate.location, dataToValidate, todayStr),
    meetingLink: validateCreateField('meetingLink', dataToValidate.meetingLink, dataToValidate, todayStr),
    maxParticipants: validateCreateField('maxParticipants', dataToValidate.maxParticipants, dataToValidate, todayStr),
    registrationDeadline: validateCreateField('registrationDeadline', dataToValidate.registrationDeadline, dataToValidate, todayStr),
    suggestedTalents: validateCreateField('suggestedTalents', dataToValidate.suggestedTalents, dataToValidate, todayStr),
  });

  const isCreateFormValid =
    !maxParticipantsBadInput &&
    !Object.values(validateAllCreateFields(formData)).some(Boolean);

  const fetchEvents = async () => {
    setLoading(true);
    try {
      const res = await eventService.getEvents();
      if (res.success) {
        setEvents(res.data);
      } else {
        setError(res.message);
      }
    } catch (err) {
      setError('Failed to load events');
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e) => {
    const { name } = e.target;
    let { value } = e.target;

    if (name === 'title') {
      value = value.replace(/\s{2,}/g, ' ');
    }

    if (name === 'maxParticipants') {
      const badInput = Boolean(e.target.validity?.badInput);
      setMaxParticipantsBadInput(badInput);
      const nextFormData = { ...formData, maxParticipants: value };
      setFormData(nextFormData);
      if (createSubmitError) setCreateSubmitError('');
      setCreateFieldErrors((prev) => ({
        ...prev,
        maxParticipants: badInput
          ? 'Maximum Participants must be a positive whole number'
          : validateCreateField('maxParticipants', value, nextFormData)
      }));
      return;
    }

    const nextFormData = { ...formData, [name]: value };
    setFormData(nextFormData);
    if (createSubmitError) setCreateSubmitError('');

    const currentToday = getTodayDateString();
    if (name in EMPTY_CREATE_ERRORS) {
      const liveErr = validateCreateField(name, value, nextFormData, currentToday);
      setCreateFieldErrors((prev) => {
        const updated = { ...prev, [name]: liveErr };
        if (name === 'eventDate' && (nextFormData.registrationDeadline !== '' || prev.registrationDeadline)) {
          updated.registrationDeadline = validateCreateField(
            'registrationDeadline',
            nextFormData.registrationDeadline,
            nextFormData,
            currentToday
          );
        }
        if ((name === 'startTime' || name === 'endTime') && (nextFormData.endTime !== '' || prev.endTime)) {
          updated.endTime = validateCreateField('endTime', nextFormData.endTime, nextFormData, currentToday);
        }
        return updated;
      });
    }
  };

  const handleCreateFieldBlur = (e) => {
    const { name, value } = e.target;
    let nextValue = value;

    if ((name === 'title' || name === 'location' || name === 'suggestedTalents') && typeof value === 'string' && value.trim().length > 0) {
      nextValue = value.trim().replace(/\s+/g, ' ');
    } else if (name === 'description' && typeof value === 'string' && value.trim().length > 0) {
      nextValue = value
        .trim()
        .replace(/[^\S\r\n]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n');
    } else if (name === 'meetingLink' && typeof value === 'string' && value.trim().length > 0) {
      nextValue = value.trim();
    }

    const nextFormData = nextValue !== value ? { ...formData, [name]: nextValue } : formData;
    if (nextValue !== value) {
      setFormData(nextFormData);
    }

    if (name in EMPTY_CREATE_ERRORS) {
      const blurErr = validateCreateField(name, nextValue, nextFormData, getTodayDateString());
      setCreateFieldErrors((prev) => ({ ...prev, [name]: blurErr }));
    }
  };

  const openCreateModal = () => {
    setFormData(EMPTY_CREATE_DATA);
    setCreateFieldErrors(EMPTY_CREATE_ERRORS);
    setCreateSubmitError('');
    setMaxParticipantsBadInput(false);
    setSuccessMessage('');
    setShowModal(true);
  };

  const closeCreateModal = () => {
    setShowModal(false);
    setCreateFieldErrors(EMPTY_CREATE_ERRORS);
    setCreateSubmitError('');
    setMaxParticipantsBadInput(false);
  };

  const handleEditInputChange = (e) => {
    const { name, value } = e.target;
    setEditFormData({ ...editFormData, [name]: value });
  };

  useEffect(() => {
    if (showEditModal && editFormData.suggestedTalents !== undefined) {
      const delayDebounceFn = setTimeout(() => {
        fetchMatchingTalentForEdit(editFormData.suggestedTalents);
      }, 500);
      return () => clearTimeout(delayDebounceFn);
    }
  }, [showEditModal, editFormData.suggestedTalents]);

  const fetchMatchingTalentForEdit = async (talentsStr) => {
    if (!talentsStr || talentsStr.trim() === '') {
      setEditMatchingEmployees([]);
      return;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/skills/all-employee-skills`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (res.ok) {
        const talents = talentsStr.split(',').map(s => s.trim()).filter(Boolean);
        const matching = data.data.filter(s => talents.includes(s.skillId?.name));
        const uniqueUsersMap = new Map();
        matching.forEach(item => {
          if (item.userId) {
            uniqueUsersMap.set(item.userId._id, { ...item.userId, talent: item.skillId?.name, level: item.level });
          }
        });
        setEditMatchingEmployees(Array.from(uniqueUsersMap.values()));
      }
    } catch (err) {
      console.error('Error fetching matching talent for preview', err);
    }
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    if (isCreatingRef.current) return;

    const preparedData = {
      ...formData,
      title:
        formData.title.trim().length > 0
          ? formData.title.trim().replace(/\s+/g, ' ')
          : formData.title,
      description:
        formData.description.trim().length > 0
          ? formData.description
              .trim()
              .replace(/[^\S\r\n]{2,}/g, ' ')
              .replace(/\n{3,}/g, '\n\n')
          : formData.description,
      location:
        formData.location.trim().length > 0
          ? formData.location.trim().replace(/\s+/g, ' ')
          : formData.location,
      meetingLink:
        formData.meetingLink.trim().length > 0
          ? formData.meetingLink.trim()
          : formData.meetingLink,
      suggestedTalents:
        formData.suggestedTalents.trim().length > 0
          ? formData.suggestedTalents.trim()
          : formData.suggestedTalents,
      maxParticipants:
        String(formData.maxParticipants || '').trim().length > 0
          ? String(formData.maxParticipants).trim()
          : formData.maxParticipants,
    };

    setFormData(preparedData);
    setCreateSubmitError('');

    const todayStr = getTodayDateString();
    const errors = validateAllCreateFields(preparedData, todayStr);
    setCreateFieldErrors(errors);

    if (maxParticipantsBadInput || Object.values(errors).some(Boolean)) {
      return;
    }

    isCreatingRef.current = true;
    setIsCreating(true);

    try {
      const payload = { ...preparedData };
      if (payload.suggestedTalents) {
        payload.suggestedTalents = payload.suggestedTalents
          .split(',')
          .map(s => s.trim().replace(/\s+/g, ' '))
          .filter(Boolean);
      } else {
        payload.suggestedTalents = [];
      }
      const res = await eventService.createEvent(payload);
      if (res.success) {
        await eventService.publishEvent(res.data._id);
        closeCreateModal();
        setFormData(EMPTY_CREATE_DATA);
        showSuccess(res.message || 'Event created and published successfully');
        fetchEvents();
      } else if (res.errors && typeof res.errors === 'object') {
        setCreateFieldErrors((prev) => ({ ...prev, ...res.errors }));
        if (Object.keys(res.errors).length === 0) {
          setCreateSubmitError(res.message || res.error || 'Error creating event');
        }
      } else {
        setCreateSubmitError(res.message || res.error || 'Error creating event');
      }
    } catch (err) {
      setCreateSubmitError(err.message || 'Error creating event');
    } finally {
      isCreatingRef.current = false;
      setIsCreating(false);
    }
  };

  const handleEditClick = (evt) => {
    setEditEventId(evt._id);
    setEditFormData({
      title: evt.title || '',
      description: evt.description || '',
      category: evt.category || 'Company Event',
      eventDate: evt.eventDate ? evt.eventDate.split('T')[0] : '',
      startTime: evt.startTime || '',
      endTime: evt.endTime || '',
      location: evt.location || '',
      meetingLink: evt.meetingLink || '',
      targetAudience: evt.targetAudience || 'All Internal Users',
      suggestedTalents: evt.suggestedTalents ? evt.suggestedTalents.join(', ') : '',
      maxParticipants: evt.maxParticipants || '',
      registrationDeadline: evt.registrationDeadline ? evt.registrationDeadline.split('T')[0] : '',
      status: evt.status,
      hasInvitedParticipants: evt.hasInvitedParticipants || false,
    });
    setEditMatchingEmployees([]);
    setShowEditModal(true);
  };

  const handleUpdateEvent = async (e) => {
    e.preventDefault();

    // Validation
    if (editFormData.eventDate && new Date(editFormData.eventDate) < new Date(new Date().setHours(0,0,0,0))) {
      return alert('Event Date cannot be in the past.');
    }
    if (editFormData.startTime && editFormData.endTime && editFormData.endTime <= editFormData.startTime) {
      return alert('End Time must be after Start Time.');
    }
    if (editFormData.registrationDeadline && editFormData.eventDate && new Date(editFormData.registrationDeadline) > new Date(editFormData.eventDate)) {
      return alert('Registration Deadline cannot be after the Event Date.');
    }

    let notifyParticipants = false;
    if (editFormData.hasInvitedParticipants) {
      const confirmMsg = "This event already has invited participants. Do you want to update the event and notify participants?";
      notifyParticipants = window.confirm(confirmMsg);
    }

    try {
      const payload = { ...editFormData, notifyParticipants };
      if (payload.suggestedTalents !== undefined) {
        payload.suggestedTalents = payload.suggestedTalents.split(',').map(s => s.trim()).filter(Boolean);
      }
      
      const res = await eventService.updateEvent(editEventId, payload);
      if (res.success) {
        setShowEditModal(false);
        fetchEvents();
      } else {
        alert(res.message || 'Error updating event');
      }
    } catch (err) {
      alert('Error updating event');
    }
  };

  const handleCancelEvent = async (id) => {
    if (!window.confirm('Are you sure you want to cancel this event?')) return;
    try {
      const res = await eventService.cancelEvent(id);
      if (res.success) {
        fetchEvents();
      }
    } catch (err) {
      alert('Error cancelling event');
    }
  };
  
  const handlePostponeClick = (id) => {
    setPostponeEventId(id);
    setPostponeData({ newDate: '', reason: '' });
    setShowPostponeModal(true);
  };

  const handlePostponeSubmit = async (e) => {
    e.preventDefault();
    if (postponeData.newDate && postponeData.newDate < todayDateStr) {
      alert('New Date cannot be in the past.');
      return;
    }
    try {
      const res = await eventService.postponeEvent(postponeEventId, postponeData);
      if (res.success) {
        setShowPostponeModal(false);
        fetchEvents();
      } else {
        alert(res.message || res.error || 'Error postponing event');
      }
    } catch (err) {
      alert(err.message || 'Error postponing event');
    }
  };
  
  const handleDeleteEvent = async (id) => {
    if (!window.confirm('Are you sure you want to permanently delete this event?')) return;
    try {
      const res = await eventService.deleteEvent(id);
      if (res.success) {
        fetchEvents();
      }
    } catch (err) {
      alert('Error deleting event');
    }
  };

  const handleWhatsAppShare = (evt) => {
    const dateStr = new Date(evt.eventDate).toLocaleDateString();
    let text = `📢 ${evt.title}\n\n📅 Date: ${dateStr}`;
    if (evt.startTime) text += `\n⏰ Time: ${evt.startTime}`;
    if (evt.location) text += `\n📍 Location: ${evt.location}`;
    if (evt.meetingLink) text += `\n🔗 Link: ${evt.meetingLink}`;
    text += `\n\nPlease check Empora for more details.`;
    
    const encodedText = encodeURIComponent(text);
    window.open(`https://wa.me/?text=${encodedText}`, '_blank');
  };

  const handleFindMatchingTalent = async (event) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/skills/all-employee-skills`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` }
      });
      const data = await res.json();
      if (res.ok) {
        const talents = event.suggestedTalents || [];
        const matching = data.data.filter(s => talents.includes(s.skillId?.name));
        const uniqueUsersMap = new Map();
        matching.forEach(item => {
          if (item.userId) {
            uniqueUsersMap.set(item.userId._id, { ...item.userId, talent: item.skillId?.name, level: item.level });
          }
        });
        const uniqueUsers = Array.from(uniqueUsersMap.values());
        
        setMatchingTalentModal({ isOpen: true, eventId: event._id, employees: uniqueUsers, eventTitle: event.title });
        setSelectedForInvite([]);
      }
    } catch (err) {
      alert('Error finding matching talent');
    }
  };

  const handleInvite = async (type) => {
    let userIds = [];
    if (type === 'selected') {
      userIds = selectedForInvite;
    } else if (type === 'all') {
      userIds = matchingTalentModal.employees.map(e => e._id);
    }

    if (userIds.length === 0) return alert('No users to invite');

    try {
      const res = await fetch(`${API_BASE_URL}/api/events/${matchingTalentModal.eventId}/invite`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`
        },
        body: JSON.stringify({ userIds })
      });
      const data = await res.json();
      if (res.ok) {
        alert('Invitations sent successfully!');
        setMatchingTalentModal({ isOpen: false, eventId: null, employees: [], eventTitle: '' });
      } else {
        alert(data.error || 'Failed to send invitations');
      }
    } catch (err) {
      alert('Error sending invitations');
    }
  };

  const toggleInviteSelection = (userId) => {
    if (selectedForInvite.includes(userId)) {
      setSelectedForInvite(selectedForInvite.filter(id => id !== userId));
    } else {
      setSelectedForInvite([...selectedForInvite, userId]);
    }
  };

  // Filter processing
  const filteredEvents = events.filter(evt => {
    const matchesSearch = evt.title.toLowerCase().includes(searchTerm.toLowerCase()) || evt.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = categoryFilter ? evt.category === categoryFilter : true;
    const matchesStatus = statusFilter ? evt.status === statusFilter : true;
    return matchesSearch && matchesCategory && matchesStatus;
  });

  return (
    <div className="evt-management">
      <div className="evt-header">
        <h2>{isEditor ? 'Manage Events' : 'Events'}</h2>
        {isEditor && (
          <button className="evt-btn-primary" onClick={openCreateModal}>
            Create Event
          </button>
        )}
      </div>

      {successMessage && <div className="evt-alert-success">{successMessage}</div>}

      <div className="evt-filters">
        <input 
          type="text" 
          placeholder="Search events..." 
          className="evt-search-input"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <select 
          className="evt-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="">All Categories</option>
          <option value="Company Event">Company Event</option>
          <option value="Meeting">Meeting</option>
          <option value="Training">Training</option>
          <option value="Workshop">Workshop</option>
          <option value="Holiday">Holiday</option>
          <option value="Birthday">Birthday</option>
          <option value="Work Anniversary">Work Anniversary</option>
          <option value="Other">Other</option>
        </select>
        <select 
          className="evt-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="Upcoming">Upcoming</option>
          <option value="Today">Today</option>
          <option value="Completed">Completed</option>
          <option value="Postponed">Postponed</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      <div className="evt-body">
        {loading ? (
          <div className="evt-loading">Loading events...</div>
        ) : error ? (
          <div className="evt-error">{error}</div>
        ) : filteredEvents.length === 0 ? (
          <div className="evt-empty">No events found.</div>
        ) : (
          <div className="evt-grid">
            {filteredEvents.map(evt => (
              <div key={evt._id} className="evt-card">
                <div className="evt-card-header">
                  <div className="evt-badge-group">
                    <span className="evt-badge category">{evt.category}</span>
                    <span className={`evt-badge status ${evt.status.toLowerCase()}`}>{evt.status}</span>
                  </div>
                  {(viewType === 'Manager' || isEditor) && (
                    <button className="evt-btn-icon" title="Share via WhatsApp" onClick={() => handleWhatsAppShare(evt)}>
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                      </svg>
                    </button>
                  )}
                </div>
                
                <h3 className="evt-card-title">{evt.title}</h3>
                
                <div className="evt-card-meta">
                  <div className="evt-meta-item">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                    {new Date(evt.eventDate).toLocaleDateString()}
                  </div>
                  {(evt.startTime || evt.endTime) && (
                    <div className="evt-meta-item">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
                      {evt.startTime || ''} {evt.endTime ? `- ${evt.endTime}` : ''}
                    </div>
                  )}
                  {evt.location && (
                    <div className="evt-meta-item">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                      {evt.location}
                    </div>
                  )}
                </div>
                
                <div className="evt-card-desc">
                  {evt.description}
                </div>
                
                <div className="evt-card-footer">
                  <div className="evt-organizer">
                    Organizer: {evt.organizerId?.firstName} {evt.organizerId?.lastName}
                  </div>
                  
                  <div className="evt-actions">
                    {evt.meetingLink && (evt.status === 'Upcoming' || evt.status === 'Today' || evt.status === 'Ongoing') && (
                      <a href={evt.meetingLink} target="_blank" rel="noreferrer" className="evt-btn-primary outline small">Join Meeting</a>
                    )}
                    {isEditor && evt.status !== 'Cancelled' && (
                      <button className="evt-btn-primary outline small" onClick={() => handleEditClick(evt)}>Edit</button>
                    )}
                    {isEditor && evt.suggestedTalents && evt.suggestedTalents.length > 0 && evt.status !== 'Cancelled' && (
                      <button className="evt-btn-primary outline small" onClick={() => handleFindMatchingTalent(evt)}>Find Matching Talent</button>
                    )}
                    {isEditor && evt.status !== 'Cancelled' && (
                      <button className="evt-btn-text text-warning" onClick={() => handlePostponeClick(evt._id)}>Postpone</button>
                    )}
                    {isEditor && evt.status !== 'Cancelled' && (
                      <button className="evt-btn-text text-danger" onClick={() => handleCancelEvent(evt._id)}>Cancel</button>
                    )}
                    {isEditor && (
                      <button className="evt-btn-text text-danger" onClick={() => handleDeleteEvent(evt._id)}>Delete</button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showModal && isEditor && (
        <div className="evt-modal-overlay">
          <div className="evt-modal">
            <div className="evt-modal-header">
              <h3>Create Event</h3>
              <button type="button" className="evt-close-btn" onClick={closeCreateModal}>&times;</button>
            </div>
            <div className="evt-modal-body">
              <form id="createEventForm" onSubmit={handleCreateEvent} noValidate>
                {createSubmitError && (
                  <div className="evt-alert-danger">{createSubmitError}</div>
                )}
                <div className="evt-form-group">
                  <label>Event Title *</label>
                  <input
                    type="text"
                    name="title"
                    value={formData.title}
                    onChange={handleInputChange}
                    onBlur={handleCreateFieldBlur}
                    aria-invalid={Boolean(createFieldErrors.title)}
                  />
                  {createFieldErrors.title && <span className="evt-field-error">{createFieldErrors.title}</span>}
                </div>
                
                <div className="evt-form-group">
                  <label>Description *</label>
                  <textarea
                    name="description"
                    value={formData.description}
                    onChange={handleInputChange}
                    onBlur={handleCreateFieldBlur}
                    rows="3"
                    aria-invalid={Boolean(createFieldErrors.description)}
                  ></textarea>
                  {createFieldErrors.description && <span className="evt-field-error">{createFieldErrors.description}</span>}
                </div>
                
                <div className="evt-form-row">
                  <div className="evt-form-group">
                    <label>Category *</label>
                    <select
                      name="category"
                      value={formData.category}
                      onChange={handleInputChange}
                      onBlur={handleCreateFieldBlur}
                      aria-invalid={Boolean(createFieldErrors.category)}
                    >
                      <option value="Company Event">Company Event</option>
                      <option value="Meeting">Meeting</option>
                      <option value="Training">Training</option>
                      <option value="Workshop">Workshop</option>
                      <option value="Holiday">Holiday</option>
                      <option value="Birthday">Birthday</option>
                      <option value="Work Anniversary">Work Anniversary</option>
                      <option value="Other">Other</option>
                    </select>
                    {createFieldErrors.category && <span className="evt-field-error">{createFieldErrors.category}</span>}
                  </div>
                  <div className="evt-form-group">
                    <label>Target Audience *</label>
                    <select
                      name="targetAudience"
                      value={formData.targetAudience}
                      onChange={handleInputChange}
                      onBlur={handleCreateFieldBlur}
                      aria-invalid={Boolean(createFieldErrors.targetAudience)}
                    >
                      <option value="All Internal Users">All Internal Users</option>
                      <option value="All Employees">All Employees</option>
                      <option value="Employees">Employees Only</option>
                      <option value="Managers">Managers Only</option>
                      <option value="HR Admins">HR Admins Only</option>
                    </select>
                    {createFieldErrors.targetAudience && <span className="evt-field-error">{createFieldErrors.targetAudience}</span>}
                  </div>
                </div>

                <div className="evt-form-row">
                  <div className="evt-form-group">
                    <label>Event Date *</label>
                    <input 
                      type="date" 
                      name="eventDate" 
                      value={formData.eventDate} 
                      onChange={handleInputChange} 
                      onBlur={handleCreateFieldBlur}
                      min={todayDateStr}
                      aria-invalid={Boolean(createFieldErrors.eventDate)}
                    />
                    {createFieldErrors.eventDate && <span className="evt-field-error">{createFieldErrors.eventDate}</span>}
                  </div>
                  <div className="evt-form-group">
                    <label>Start Time (Optional)</label>
                    <input
                      type="time"
                      name="startTime"
                      value={formData.startTime}
                      onChange={handleInputChange}
                      onBlur={handleCreateFieldBlur}
                      aria-invalid={Boolean(createFieldErrors.startTime)}
                    />
                    {createFieldErrors.startTime && <span className="evt-field-error">{createFieldErrors.startTime}</span>}
                  </div>
                  <div className="evt-form-group">
                    <label>End Time (Optional)</label>
                    <input
                      type="time"
                      name="endTime"
                      value={formData.endTime}
                      onChange={handleInputChange}
                      onBlur={handleCreateFieldBlur}
                      aria-invalid={Boolean(createFieldErrors.endTime)}
                    />
                    {createFieldErrors.endTime && <span className="evt-field-error">{createFieldErrors.endTime}</span>}
                  </div>
                </div>
                
                <div className="evt-form-row">
                  <div className="evt-form-group">
                    <label>Location (Optional)</label>
                    <input
                      type="text"
                      name="location"
                      value={formData.location}
                      onChange={handleInputChange}
                      onBlur={handleCreateFieldBlur}
                      placeholder="e.g. Main Auditorium"
                      aria-invalid={Boolean(createFieldErrors.location)}
                    />
                    {createFieldErrors.location && <span className="evt-field-error">{createFieldErrors.location}</span>}
                  </div>
                  <div className="evt-form-group">
                    <label>Meeting Link (Optional)</label>
                    <input
                      type="url"
                      name="meetingLink"
                      value={formData.meetingLink}
                      onChange={handleInputChange}
                      onBlur={handleCreateFieldBlur}
                      placeholder="https://zoom.us/..."
                      aria-invalid={Boolean(createFieldErrors.meetingLink)}
                    />
                    {createFieldErrors.meetingLink && <span className="evt-field-error">{createFieldErrors.meetingLink}</span>}
                  </div>
                </div>

                <div className="evt-form-row">
                  <div className="evt-form-group">
                    <label>Maximum Participants (Optional)</label>
                    <input
                      type="number"
                      name="maxParticipants"
                      value={formData.maxParticipants || ''}
                      onChange={handleInputChange}
                      onBlur={handleCreateFieldBlur}
                      min="1"
                      step="1"
                      aria-invalid={Boolean(createFieldErrors.maxParticipants)}
                    />
                    {createFieldErrors.maxParticipants && <span className="evt-field-error">{createFieldErrors.maxParticipants}</span>}
                  </div>
                  <div className="evt-form-group">
                    <label>Registration Deadline (Optional)</label>
                    <input 
                      type="date" 
                      name="registrationDeadline" 
                      value={formData.registrationDeadline || ''} 
                      onChange={handleInputChange} 
                      onBlur={handleCreateFieldBlur}
                      min={todayDateStr}
                      {...(formData.eventDate ? { max: formData.eventDate } : {})}
                      aria-invalid={Boolean(createFieldErrors.registrationDeadline)}
                    />
                    {createFieldErrors.registrationDeadline && <span className="evt-field-error">{createFieldErrors.registrationDeadline}</span>}
                  </div>
                </div>

                <div className="evt-form-row">
                  <div className="evt-form-group" style={{ width: '100%' }}>
                    <label>Suggested Talents (Comma separated)</label>
                    <input
                      type="text"
                      name="suggestedTalents"
                      value={formData.suggestedTalents}
                      onChange={handleInputChange}
                      onBlur={handleCreateFieldBlur}
                      placeholder="e.g. Singing, Guitar, React"
                      aria-invalid={Boolean(createFieldErrors.suggestedTalents)}
                    />
                    {createFieldErrors.suggestedTalents && <span className="evt-field-error">{createFieldErrors.suggestedTalents}</span>}
                  </div>
                </div>
              </form>
            </div>
            <div className="evt-modal-footer">
              <button type="button" className="evt-btn-secondary" onClick={closeCreateModal}>Cancel</button>
              <button
                type="submit"
                form="createEventForm"
                className="evt-btn-primary"
                disabled={isCreating || !isCreateFormValid}
              >
                {isCreating ? 'Creating...' : 'Create & Publish Event'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditModal && isEditor && (
        <div className="evt-modal-overlay">
          <div className="evt-modal" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="evt-modal-header">
              <h3>Edit Event</h3>
              <button className="evt-close-btn" onClick={() => setShowEditModal(false)}>&times;</button>
            </div>
            <div className="evt-modal-body">
              <form id="editEventForm" onSubmit={handleUpdateEvent}>
                <div className="evt-form-group">
                  <label>Event Title *</label>
                  <input type="text" name="title" value={editFormData.title} onChange={handleEditInputChange} required />
                </div>
                
                <div className="evt-form-group">
                  <label>Description *</label>
                  <textarea name="description" value={editFormData.description} onChange={handleEditInputChange} rows="3" required></textarea>
                </div>
                
                <div className="evt-form-row">
                  <div className="evt-form-group">
                    <label>Category *</label>
                    <select name="category" value={editFormData.category} onChange={handleEditInputChange} required>
                      <option value="Company Event">Company Event</option>
                      <option value="Meeting">Meeting</option>
                      <option value="Training">Training</option>
                      <option value="Workshop">Workshop</option>
                      <option value="Holiday">Holiday</option>
                      <option value="Birthday">Birthday</option>
                      <option value="Work Anniversary">Work Anniversary</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div className="evt-form-group">
                    <label>Target Audience *</label>
                    <select name="targetAudience" value={editFormData.targetAudience} onChange={handleEditInputChange} required>
                      <option value="All Internal Users">All Internal Users</option>
                      <option value="All Employees">All Employees</option>
                      <option value="Employees">Employees Only</option>
                      <option value="Managers">Managers Only</option>
                      <option value="HR Admins">HR Admins Only</option>
                    </select>
                  </div>
                </div>

                <div className="evt-form-row">
                  <div className="evt-form-group">
                    <label>Event Date *</label>
                    <input type="date" name="eventDate" value={editFormData.eventDate} onChange={handleEditInputChange} required />
                  </div>
                  <div className="evt-form-group">
                    <label>Start Time (Optional)</label>
                    <input type="time" name="startTime" value={editFormData.startTime} onChange={handleEditInputChange} />
                  </div>
                  <div className="evt-form-group">
                    <label>End Time (Optional)</label>
                    <input type="time" name="endTime" value={editFormData.endTime} onChange={handleEditInputChange} />
                  </div>
                </div>
                
                <div className="evt-form-row">
                  <div className="evt-form-group">
                    <label>Location (Optional)</label>
                    <input type="text" name="location" value={editFormData.location} onChange={handleEditInputChange} placeholder="e.g. Main Auditorium" />
                  </div>
                  <div className="evt-form-group">
                    <label>Meeting Link (Optional)</label>
                    <input type="url" name="meetingLink" value={editFormData.meetingLink} onChange={handleEditInputChange} placeholder="https://zoom.us/..." />
                  </div>
                </div>

                <div className="evt-form-row">
                  <div className="evt-form-group">
                    <label>Maximum Participants (Optional)</label>
                    <input type="number" name="maxParticipants" value={editFormData.maxParticipants || ''} onChange={handleEditInputChange} min="1" />
                  </div>
                  <div className="evt-form-group">
                    <label>Registration Deadline (Optional)</label>
                    <input type="date" name="registrationDeadline" value={editFormData.registrationDeadline || ''} onChange={handleEditInputChange} />
                  </div>
                </div>

                <div className="evt-form-row">
                  <div className="evt-form-group" style={{ width: '100%' }}>
                    <label>Suggested Talents (Comma separated)</label>
                    <input type="text" name="suggestedTalents" value={editFormData.suggestedTalents} onChange={handleEditInputChange} placeholder="e.g. Singing, Guitar, React" />
                    {editMatchingEmployees.length > 0 && (
                      <div style={{ marginTop: '10px', padding: '10px', background: '#f3f4f6', borderRadius: '4px' }}>
                        <span style={{ fontSize: '0.85rem', color: '#4b5563', fontWeight: '500' }}>Matched Talent Preview:</span>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                          {editMatchingEmployees.map(emp => (
                            <span key={emp._id} style={{ fontSize: '0.75rem', background: '#e5e7eb', padding: '4px 8px', borderRadius: '12px' }}>
                              {emp.firstName} {emp.lastName} ({emp.talent})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </form>
            </div>
            <div className="evt-modal-footer">
              <button type="button" className="evt-btn-secondary" onClick={() => setShowEditModal(false)}>Cancel</button>
              <button type="submit" form="editEventForm" className="evt-btn-primary">Save Changes</button>
            </div>
          </div>
        </div>
      )}
      {showPostponeModal && isEditor && (
        <div className="evt-modal-overlay">
          <div className="evt-modal" style={{ maxWidth: '400px' }}>
            <div className="evt-modal-header">
              <h3>Postpone Event</h3>
              <button className="evt-close-btn" onClick={() => setShowPostponeModal(false)}>&times;</button>
            </div>
            <div className="evt-modal-body">
              <form onSubmit={handlePostponeSubmit}>
                <div className="evt-form-group">
                  <label>New Date *</label>
                  <input 
                    type="date" 
                    value={postponeData.newDate} 
                    onChange={(e) => setPostponeData({...postponeData, newDate: e.target.value})} 
                    min={todayDateStr}
                    required 
                  />
                </div>
                <div className="evt-form-group">
                  <label>Reason (Optional)</label>
                  <textarea 
                    value={postponeData.reason} 
                    onChange={(e) => setPostponeData({...postponeData, reason: e.target.value})} 
                    rows="3" 
                  ></textarea>
                </div>
                <div className="evt-modal-footer">
                  <button type="button" className="evt-btn-text" onClick={() => setShowPostponeModal(false)}>Cancel</button>
                  <button type="submit" className="evt-btn-primary">Confirm Postpone</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {matchingTalentModal.isOpen && (
        <div className="evt-modal-overlay">
          <div className="evt-modal" style={{ maxWidth: '600px' }}>
            <div className="evt-modal-header">
              <h3>Match Talent - {matchingTalentModal.eventTitle}</h3>
              <button className="evt-close-btn" onClick={() => setMatchingTalentModal({ isOpen: false, eventId: null, employees: [], eventTitle: '' })}>&times;</button>
            </div>
            <div className="evt-modal-body" style={{ maxHeight: '400px', overflowY: 'auto' }}>
              {matchingTalentModal.employees.length === 0 ? (
                <p>No employees found matching the suggested talents.</p>
              ) : (
                <table className="certs-table" style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                      <th style={{ padding: '8px' }}>Select</th>
                      <th style={{ padding: '8px' }}>Employee</th>
                      <th style={{ padding: '8px' }}>Department</th>
                      <th style={{ padding: '8px' }}>Talent</th>
                      <th style={{ padding: '8px' }}>Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matchingTalentModal.employees.map(emp => (
                      <tr key={emp._id} style={{ borderBottom: '1px solid #e5e7eb' }}>
                        <td style={{ padding: '8px' }}>
                          <input 
                            type="checkbox" 
                            checked={selectedForInvite.includes(emp._id)}
                            onChange={() => toggleInviteSelection(emp._id)}
                          />
                        </td>
                        <td style={{ padding: '8px' }}>{emp.firstName} {emp.lastName}</td>
                        <td style={{ padding: '8px' }}>{emp.departmentName || 'N/A'}</td>
                        <td style={{ padding: '8px' }}><strong>{emp.talent}</strong></td>
                        <td style={{ padding: '8px' }}>{emp.level}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="evt-modal-footer">
              <button type="button" className="evt-btn-text" onClick={() => setMatchingTalentModal({ isOpen: false, eventId: null, employees: [], eventTitle: '' })}>Cancel</button>
              {matchingTalentModal.employees.length > 0 && (
                <>
                  <button type="button" className="evt-btn-secondary" onClick={() => handleInvite('selected')} disabled={selectedForInvite.length === 0}>Invite Selected</button>
                  <button type="button" className="evt-btn-primary" onClick={() => handleInvite('all')}>Invite All Matching</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default EventManagement;
