import { Request, Response } from 'express';
import { Asset } from '../models/asset.model';
import { AssetAssignmentHistory } from '../models/assetAssignmentHistory.model';
import { User } from '../models/user.model';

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
  'Other',
];

const ALLOWED_ASSET_CONDITIONS = ['New', 'Good', 'Fair', 'Damaged'];
const ALLOWED_ASSET_STATUSES = ['Available', 'Assigned', 'Under Maintenance', 'Retired'];

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const normalizeSingleLineSpaces = (value: string): string =>
  value.trim().replace(/\s+/g, ' ');

const hasMeaningfulWords = (text: string): boolean => {
  const words = text.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const alphaWords = words.filter((w) => /^[A-Za-z]+$/.test(w));
  if (alphaWords.length === 0) {
    return words.some(
      (w) => /[A-Za-z]{2,}/.test(w) && !/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w)
    );
  }
  return alphaWords.some((w) => {
    if (/^([bcdfghjkmnpqrstvwxyz])\1/i.test(w)) return false;
    if (w.length >= 3 && !/[aeiouyAEIOUY]/.test(w)) return false;
    return true;
  });
};

const hasRepeatedMeaninglessLetters = (text: string): boolean => {
  const words = text.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.some(
    (w) => w.toLowerCase() !== 'www' && /([A-Za-z])\1{2,}/i.test(w)
  );
};

const validateAssetIdInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Asset ID is required', normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Asset ID cannot be empty or contain only spaces'
          : 'Asset ID is required',
      normalized: '',
    };
  }

  const trimmed = value.trim();

  if (/\s/.test(trimmed)) {
    return { error: 'Asset ID cannot contain spaces', normalized: trimmed };
  }
  if (!/^[A-Za-z0-9-]+$/.test(trimmed)) {
    return {
      error: 'Asset ID can only contain letters, numbers, and hyphens',
      normalized: trimmed,
    };
  }
  if (!/[A-Za-z0-9]/.test(trimmed)) {
    return {
      error: 'Asset ID must contain letters and/or numbers',
      normalized: trimmed,
    };
  }
  if (!/^[A-Za-z0-9]/.test(trimmed) || !/[A-Za-z0-9]$/.test(trimmed)) {
    return {
      error: 'Asset ID must start and end with a letter or number',
      normalized: trimmed,
    };
  }
  if (/--/.test(trimmed)) {
    return { error: 'Asset ID cannot contain consecutive hyphens', normalized: trimmed };
  }
  if (trimmed.length < 3) {
    return { error: 'Asset ID must be at least 3 characters', normalized: trimmed };
  }
  if (trimmed.length > 30) {
    return { error: 'Asset ID cannot exceed 30 characters', normalized: trimmed };
  }

  return { normalized: trimmed };
};

const validateAssetNameInput = (
  value: unknown
): { error?: string; normalized: string } => {
  if (value === undefined || value === null || typeof value !== 'string') {
    return { error: 'Asset name is required', normalized: '' };
  }
  if (value.trim().length === 0) {
    return {
      error:
        value.length > 0
          ? 'Asset name cannot be empty or contain only spaces'
          : 'Asset name is required',
      normalized: '',
    };
  }

  const normalized = normalizeSingleLineSpaces(value);

  if (!/^[A-Za-z0-9 -]+$/.test(normalized)) {
    return {
      error: 'Asset name can only contain letters, numbers, spaces, and hyphens',
      normalized,
    };
  }
  if (!/[A-Za-z]/.test(normalized)) {
    return {
      error: /^\d+$/.test(normalized)
        ? 'Asset name cannot contain numbers only; it must include at least one letter'
        : 'Asset name must contain at least one alphabetic character',
      normalized,
    };
  }
  if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9]$/.test(normalized)) {
    return {
      error: 'Asset name must start and end with a letter or number',
      normalized,
    };
  }
  if (/-\s*-/.test(normalized)) {
    return { error: 'Asset name cannot contain consecutive hyphens', normalized };
  }
  if (hasRepeatedMeaninglessLetters(normalized)) {
    return {
      error: 'Asset name must contain meaningful text without repeated random characters',
      normalized,
    };
  }
  if (!hasMeaningfulWords(normalized)) {
    return { error: 'Asset name must contain meaningful text', normalized };
  }
  if (normalized.length < 2) {
    return { error: 'Asset name must be at least 2 characters', normalized };
  }
  if (normalized.length > 100) {
    return { error: 'Asset name cannot exceed 100 characters', normalized };
  }

  return { normalized };
};

const validateBrandInput = (
  value: unknown
): { error?: string; normalized?: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: undefined };
  }
  if (typeof value !== 'string') {
    return { error: 'Brand must be a valid text value' };
  }
  if (value.trim().length === 0) {
    return { error: 'Brand cannot contain only spaces' };
  }

  const normalized = normalizeSingleLineSpaces(value);

  if (!/^[A-Za-z0-9 .&'-]+$/.test(normalized)) {
    return {
      error: 'Brand can only contain letters, numbers, spaces, and standard punctuation (. & \' -)',
    };
  }
  if (!/[A-Za-z]/.test(normalized)) {
    return {
      error: /^\d+$/.test(normalized)
        ? 'Brand cannot contain numbers only; it must include at least one letter'
        : 'Brand must contain at least one alphabetic character',
    };
  }
  if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9.]$/.test(normalized)) {
    return { error: 'Brand must start with a letter or number and end cleanly' };
  }
  if (/([.&'-])\s*\1/.test(normalized)) {
    return { error: 'Brand cannot contain consecutive punctuation' };
  }
  if (hasRepeatedMeaninglessLetters(normalized)) {
    return { error: 'Brand must contain meaningful text without repeated random characters' };
  }
  if (!hasMeaningfulWords(normalized)) {
    return { error: 'Brand must contain meaningful text' };
  }
  if (normalized.length > 100) {
    return { error: 'Brand cannot exceed 100 characters' };
  }

  return { normalized };
};

const validateModelInput = (
  value: unknown
): { error?: string; normalized?: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: undefined };
  }
  if (typeof value !== 'string') {
    return { error: 'Model must be a valid text value' };
  }
  if (value.trim().length === 0) {
    return { error: 'Model cannot contain only spaces' };
  }

  const normalized = normalizeSingleLineSpaces(value);

  if (!/^[A-Za-z0-9 -]+$/.test(normalized)) {
    return { error: 'Model can only contain letters, numbers, spaces, and hyphens' };
  }
  if (!/[A-Za-z0-9]/.test(normalized)) {
    return { error: 'Model cannot contain special characters alone' };
  }
  if (!/^[A-Za-z0-9]/.test(normalized) || !/[A-Za-z0-9]$/.test(normalized)) {
    return { error: 'Model must start and end with a letter or number' };
  }
  if (/-\s*-/.test(normalized)) {
    return { error: 'Model cannot contain consecutive hyphens' };
  }
  if (normalized.length > 100) {
    return { error: 'Model cannot exceed 100 characters' };
  }

  return { normalized };
};

const validateSerialNumberInput = (
  value: unknown
): { error?: string; normalized?: string } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: undefined };
  }
  if (typeof value !== 'string') {
    return { error: 'Serial number must be a valid text value' };
  }
  if (value.trim().length === 0) {
    return { error: 'Serial number cannot contain only spaces' };
  }

  const trimmed = value.trim();

  if (/\s/.test(trimmed)) {
    return { error: 'Serial number cannot contain spaces' };
  }
  if (!/^[A-Za-z0-9-]+$/.test(trimmed)) {
    return { error: 'Serial number can only contain letters, numbers, and hyphens' };
  }
  if (!/[A-Za-z0-9]/.test(trimmed)) {
    return { error: 'Serial number cannot contain special characters alone' };
  }
  if (!/^[A-Za-z0-9]/.test(trimmed) || !/[A-Za-z0-9]$/.test(trimmed)) {
    return { error: 'Serial number must start and end with a letter or number' };
  }
  if (/--/.test(trimmed)) {
    return { error: 'Serial number cannot contain consecutive hyphens' };
  }
  if (trimmed.length > 100) {
    return { error: 'Serial number cannot exceed 100 characters' };
  }

  return { normalized: trimmed };
};

const validatePurchaseDateInput = (
  value: unknown
): { error?: string; normalized?: Date } => {
  if (value === undefined || value === null || value === '') {
    return { normalized: undefined };
  }
  if (typeof value !== 'string' && !(value instanceof Date)) {
    return { error: 'Please select a valid purchase date' };
  }

  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return { normalized: undefined };
    }
    const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (ymdMatch) {
      const year = Number(ymdMatch[1]);
      const month = Number(ymdMatch[2]);
      const day = Number(ymdMatch[3]);
      const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
      if (
        parsed.getFullYear() !== year ||
        parsed.getMonth() !== month - 1 ||
        parsed.getDate() !== day
      ) {
        return { error: 'Please enter a valid purchase date' };
      }
      if (parsed.getTime() > todayEnd.getTime()) {
        return { error: 'Purchase date cannot be in the future' };
      }
      return { normalized: parsed };
    }
  }

  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) {
    return { error: 'Please enter a valid purchase date' };
  }
  if (parsed.getTime() > todayEnd.getTime()) {
    return { error: 'Purchase date cannot be in the future' };
  }

  return { normalized: parsed };
};

export const createAsset = async (req: Request, res: Response) => {
  try {
    const {
      assetName,
      assetId,
      category,
      brand,
      deviceModel,
      model,
      serialNumber,
      purchaseDate,
      warrantyExpiry,
      condition,
      status,
      notes,
    } = req.body;

    const errors: Record<string, string> = {};

    const assetIdResult = validateAssetIdInput(assetId);
    if (assetIdResult.error) {
      errors.assetId = assetIdResult.error;
    } else {
      const existingAsset = await Asset.findOne({
        assetId: { $regex: new RegExp(`^${escapeRegex(assetIdResult.normalized)}$`, 'i') },
      });
      if (existingAsset) {
        errors.assetId = 'Asset ID already exists';
      }
    }

    const assetNameResult = validateAssetNameInput(assetName);
    if (assetNameResult.error) {
      errors.assetName = assetNameResult.error;
    }

    if (
      !category ||
      typeof category !== 'string' ||
      !ALLOWED_ASSET_CATEGORIES.includes(category)
    ) {
      errors.category = 'Please select a valid category';
    }

    const resolvedCondition =
      condition === undefined || condition === null || condition === ''
        ? 'New'
        : condition;
    if (
      typeof resolvedCondition !== 'string' ||
      !ALLOWED_ASSET_CONDITIONS.includes(resolvedCondition)
    ) {
      errors.condition = 'Please select a valid condition (New, Good, Fair, or Damaged)';
    }

    const brandResult = validateBrandInput(brand);
    if (brandResult.error) {
      errors.brand = brandResult.error;
    }

    const rawModel = deviceModel !== undefined ? deviceModel : model;
    const modelResult = validateModelInput(rawModel);
    if (modelResult.error) {
      errors.deviceModel = modelResult.error;
    }

    const serialResult = validateSerialNumberInput(serialNumber);
    if (serialResult.error) {
      errors.serialNumber = serialResult.error;
    } else if (serialResult.normalized) {
      const existingSerial = await Asset.findOne({
        serialNumber: {
          $regex: new RegExp(`^${escapeRegex(serialResult.normalized)}$`, 'i'),
        },
      });
      if (existingSerial) {
        errors.serialNumber = 'Serial Number already exists';
      }
    }

    const purchaseDateResult = validatePurchaseDateInput(purchaseDate);
    if (purchaseDateResult.error) {
      errors.purchaseDate = purchaseDateResult.error;
    }

    const resolvedStatus =
      status === undefined || status === null || status === '' ? 'Available' : status;
    if (
      typeof resolvedStatus !== 'string' ||
      !ALLOWED_ASSET_STATUSES.includes(resolvedStatus)
    ) {
      errors.status = 'Invalid asset status';
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({
        success: false,
        message: Object.values(errors)[0],
        errors,
      });
    }

    const assetData: Record<string, any> = {
      assetName: assetNameResult.normalized,
      assetId: assetIdResult.normalized,
      category,
      condition: resolvedCondition,
      status: resolvedStatus,
      createdBy: (req as any).user.id,
    };

    if (brandResult.normalized) assetData.brand = brandResult.normalized;
    if (modelResult.normalized) assetData.deviceModel = modelResult.normalized;
    if (serialResult.normalized) assetData.serialNumber = serialResult.normalized;
    if (purchaseDateResult.normalized) assetData.purchaseDate = purchaseDateResult.normalized;
    if (warrantyExpiry) assetData.warrantyExpiry = warrantyExpiry;
    if (typeof notes === 'string' && notes.trim()) assetData.notes = notes.trim();

    const asset = await Asset.create(assetData);

    res.status(201).json({
      success: true,
      data: asset,
      message: 'Asset added successfully',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getAllAssets = async (req: Request, res: Response) => {
  try {
    const { category, status, condition, search } = req.query;

    let query: any = {};

    if (category) query.category = category;
    if (status) query.status = status;
    if (condition) query.condition = condition;

    if (search) {
      query.$or = [
        { assetName: { $regex: search as string, $options: 'i' } },
        { assetId: { $regex: search as string, $options: 'i' } },
        { serialNumber: { $regex: search as string, $options: 'i' } },
      ];
      const users = await User.find({
        $or: [
          { firstName: { $regex: search as string, $options: 'i' } },
          { lastName: { $regex: search as string, $options: 'i' } },
          { employeeCode: { $regex: search as string, $options: 'i' } },
        ]
      }).select('_id');
      
      if (users.length > 0) {
        query.$or.push({ assignedTo: { $in: users.map(u => u._id) } });
      }
    }

    const assets = await Asset.find(query)
      .populate('assignedTo', 'firstName lastName employeeCode department')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: assets.length, data: assets });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getAssetById = async (req: Request, res: Response) => {
  try {
    const asset = await Asset.findById(req.params.id)
      .populate('assignedTo', 'firstName lastName employeeCode department')
      .populate('createdBy', 'firstName lastName');

    if (!asset) {
      return res.status(404).json({ success: false, message: 'Asset not found' });
    }

    res.status(200).json({ success: true, data: asset });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateAsset = async (req: Request, res: Response) => {
  try {
    const {
      assetId,
      assetName,
      category,
      brand,
      deviceModel,
      model,
      serialNumber,
      purchaseDate,
      warrantyExpiry,
      condition,
      notes,
    } = req.body;

    const asset = await Asset.findById(req.params.id);
    if (!asset) {
      return res.status(404).json({ success: false, message: 'Asset not found' });
    }

    const errors: Record<string, string> = {};

    if (assetId !== undefined) {
      const assetIdResult = validateAssetIdInput(assetId);
      if (assetIdResult.error) {
        errors.assetId = assetIdResult.error;
      } else {
        const existingAsset = await Asset.findOne({
          assetId: { $regex: new RegExp(`^${escapeRegex(assetIdResult.normalized)}$`, 'i') },
          _id: { $ne: asset._id },
        });
        if (existingAsset) {
          errors.assetId = 'Asset ID already exists';
        } else {
          asset.assetId = assetIdResult.normalized;
        }
      }
    }

    if (assetName !== undefined) {
      const assetNameResult = validateAssetNameInput(assetName);
      if (assetNameResult.error) errors.assetName = assetNameResult.error;
      else asset.assetName = assetNameResult.normalized;
    }

    if (category !== undefined) {
      if (
        !category ||
        typeof category !== 'string' ||
        !ALLOWED_ASSET_CATEGORIES.includes(category)
      ) {
        errors.category = 'Please select a valid category';
      } else {
        asset.category = category;
      }
    }

    if (condition !== undefined) {
      if (
        !condition ||
        typeof condition !== 'string' ||
        !ALLOWED_ASSET_CONDITIONS.includes(condition)
      ) {
        errors.condition = 'Please select a valid condition (New, Good, Fair, or Damaged)';
      } else {
        asset.condition = condition as any;
      }
    }

    if (brand !== undefined) {
      const brandResult = validateBrandInput(brand);
      if (brandResult.error) errors.brand = brandResult.error;
      else asset.brand = brandResult.normalized;
    }

    const rawModel = deviceModel !== undefined ? deviceModel : model;
    if (rawModel !== undefined) {
      const modelResult = validateModelInput(rawModel);
      if (modelResult.error) errors.deviceModel = modelResult.error;
      else asset.deviceModel = modelResult.normalized;
    }

    if (serialNumber !== undefined) {
      const serialResult = validateSerialNumberInput(serialNumber);
      if (serialResult.error) {
        errors.serialNumber = serialResult.error;
      } else if (serialResult.normalized) {
        const existingSerial = await Asset.findOne({
          serialNumber: {
            $regex: new RegExp(`^${escapeRegex(serialResult.normalized)}$`, 'i'),
          },
          _id: { $ne: asset._id },
        });
        if (existingSerial) {
          errors.serialNumber = 'Serial Number already exists';
        } else {
          asset.serialNumber = serialResult.normalized;
        }
      } else {
        asset.serialNumber = undefined;
      }
    }

    if (purchaseDate !== undefined) {
      const purchaseDateResult = validatePurchaseDateInput(purchaseDate);
      if (purchaseDateResult.error) errors.purchaseDate = purchaseDateResult.error;
      else asset.purchaseDate = purchaseDateResult.normalized;
    }

    if (warrantyExpiry !== undefined) {
      asset.warrantyExpiry = warrantyExpiry || undefined;
    }

    if (notes !== undefined) {
      asset.notes = typeof notes === 'string' ? notes.trim() : notes;
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({
        success: false,
        message: Object.values(errors)[0],
        errors,
      });
    }

    await asset.save();

    res.status(200).json({
      success: true,
      data: asset,
      message: 'Asset updated successfully',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const assignAsset = async (req: Request, res: Response) => {
  try {
    const { employeeId, assignedDate, conditionAtAssignment, notes } = req.body;
    
    const asset = await Asset.findById(req.params.id);
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });

    if (asset.status === 'Retired' || asset.status === 'Under Maintenance') {
      return res.status(400).json({ success: false, message: `Cannot assign a ${asset.status} asset` });
    }
    if (asset.status === 'Assigned') {
      return res.status(400).json({ success: false, message: 'Asset is already assigned. Please return or transfer it first.' });
    }

    const employee = await User.findById(employeeId);
    if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' });

    asset.assignedTo = employeeId;
    asset.status = 'Assigned';
    if (conditionAtAssignment) asset.condition = conditionAtAssignment;
    await asset.save();

    await AssetAssignmentHistory.create({
      assetId: asset._id,
      employeeId,
      action: 'ASSIGNED',
      assignedDate: assignedDate || new Date(),
      conditionAtAssignment: conditionAtAssignment || asset.condition,
      notes,
      performedBy: (req as any).user.id
    });

    res.status(200).json({ success: true, data: asset });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const returnAsset = async (req: Request, res: Response) => {
  try {
    const { returnDate, conditionAtReturn, notes } = req.body;
    
    const asset = await Asset.findById(req.params.id);
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });

    if (asset.status !== 'Assigned') {
      return res.status(400).json({ success: false, message: 'Only assigned assets can be returned' });
    }

    const employeeId = asset.assignedTo;
    
    asset.assignedTo = undefined;
    asset.status = 'Available';
    if (conditionAtReturn) asset.condition = conditionAtReturn;
    await asset.save();

    await AssetAssignmentHistory.create({
      assetId: asset._id,
      employeeId: employeeId,
      action: 'RETURNED',
      returnedDate: returnDate || new Date(),
      conditionAtReturn: conditionAtReturn || asset.condition,
      notes,
      performedBy: (req as any).user.id
    });

    res.status(200).json({ success: true, data: asset });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const transferAsset = async (req: Request, res: Response) => {
  try {
    const { newEmployeeId, transferDate, condition, notes } = req.body;
    
    const asset = await Asset.findById(req.params.id);
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });

    if (asset.status !== 'Assigned') {
      return res.status(400).json({ success: false, message: 'Only assigned assets can be transferred' });
    }

    const oldEmployeeId = asset.assignedTo;
    const newEmployee = await User.findById(newEmployeeId);
    if (!newEmployee) return res.status(404).json({ success: false, message: 'New employee not found' });

    asset.assignedTo = newEmployeeId;
    if (condition) asset.condition = condition;
    await asset.save();

    // Log return for old employee
    await AssetAssignmentHistory.create({
      assetId: asset._id,
      employeeId: oldEmployeeId,
      action: 'RETURNED',
      returnedDate: transferDate || new Date(),
      conditionAtReturn: condition || asset.condition,
      notes: `Transferred to ${newEmployee.firstName} ${newEmployee.lastName}. ${notes || ''}`,
      performedBy: (req as any).user.id
    });

    // Log assignment for new employee
    await AssetAssignmentHistory.create({
      assetId: asset._id,
      employeeId: newEmployeeId,
      action: 'ASSIGNED',
      assignedDate: transferDate || new Date(),
      conditionAtAssignment: condition || asset.condition,
      notes: `Transferred from previous owner. ${notes || ''}`,
      performedBy: (req as any).user.id
    });

    res.status(200).json({ success: true, data: asset });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const maintainAsset = async (req: Request, res: Response) => {
  try {
    const { maintenanceStartDate, endDate, reason, notes, status } = req.body;
    
    const asset = await Asset.findById(req.params.id);
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });

    if (status === 'Available') {
      if (asset.status !== 'Under Maintenance') {
        return res.status(400).json({ success: false, message: 'Asset is not under maintenance' });
      }
      asset.status = 'Available';
    } else {
      if (asset.status === 'Assigned') {
        return res.status(400).json({ success: false, message: 'Asset is currently assigned. Return it before maintenance.' });
      }
      asset.status = 'Under Maintenance';
    }
    
    await asset.save();

    await AssetAssignmentHistory.create({
      assetId: asset._id,
      action: 'MAINTENANCE',
      assignedDate: maintenanceStartDate || new Date(),
      returnedDate: endDate,
      notes: `${reason ? 'Reason: ' + reason + '. ' : ''}${notes || ''}`,
      performedBy: (req as any).user.id
    });

    res.status(200).json({ success: true, data: asset });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const retireAsset = async (req: Request, res: Response) => {
  try {
    const { retirementDate, reason, notes } = req.body;
    
    const asset = await Asset.findById(req.params.id);
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });

    if (asset.status === 'Assigned') {
      return res.status(400).json({ success: false, message: 'Return the asset before retiring it' });
    }

    asset.status = 'Retired';
    await asset.save();

    await AssetAssignmentHistory.create({
      assetId: asset._id,
      action: 'RETIRED',
      assignedDate: retirementDate || new Date(),
      notes: `${reason ? 'Reason: ' + reason + '. ' : ''}${notes || ''}`,
      performedBy: (req as any).user.id
    });

    res.status(200).json({ success: true, data: asset });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getAssetHistory = async (req: Request, res: Response) => {
  try {
    const history = await AssetAssignmentHistory.find({ assetId: req.params.id })
      .populate('employeeId', 'firstName lastName employeeCode')
      .populate('performedBy', 'firstName lastName')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, data: history });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getMyAssets = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const assets = await Asset.find({ assignedTo: userId, status: 'Assigned' })
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, data: assets });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getTeamAssets = async (req: Request, res: Response) => {
  try {
    const managerId = (req as any).user.id;
    
    // 1. Find projects where managerId is the current user
    const { Project } = await import('../models/project.model');
    const projects = await Project.find({ managerId });
    
    // 2. Extract unique team member IDs
    const teamMemberIdsSet = new Set(projects.flatMap(p => p.teamMembers.map(id => id.toString())));
    const teamMemberIds = [...teamMemberIdsSet];
    
    if (teamMemberIds.length === 0) {
      return res.status(200).json({ success: true, data: [] });
    }

    // 3. Fetch assets assigned to these team members
    const teamAssets = await Asset.find({ 
      assignedTo: { $in: teamMemberIds },
      status: 'Assigned' 
    })
      .populate('assignedTo', 'firstName lastName employeeCode')
      .sort({ createdAt: -1 })
      .lean();
      
    // Populate department and designation names for the frontend
    const { User } = await import('../models/user.model');
    const assignedUserIds = [...new Set(teamAssets.map(a => (a.assignedTo as any)?._id))].filter(id => id);
    
    if (assignedUserIds.length > 0) {
      const users = await User.find({ _id: { $in: assignedUserIds } })
        .populate('departmentId', 'departmentName')
        .populate('designationId', 'designationName')
        .lean();
        
      const userMap = new Map();
      users.forEach((u: any) => userMap.set(u._id.toString(), u));
      
      teamAssets.forEach((asset: any) => {
        if (asset.assignedTo) {
          const userDetails = userMap.get(asset.assignedTo._id.toString());
          if (userDetails) {
            asset.assignedTo.departmentName = userDetails.departmentId?.departmentName || 'Not Assigned';
            asset.assignedTo.designationName = userDetails.designationId?.designationName || 'Not Set';
          }
        }
      });
    }

    res.status(200).json({ success: true, data: teamAssets });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getAssetStats = async (req: Request, res: Response) => {
  try {
    const total = await Asset.countDocuments();
    const available = await Asset.countDocuments({ status: 'Available' });
    const assigned = await Asset.countDocuments({ status: 'Assigned' });
    const maintenance = await Asset.countDocuments({ status: 'Under Maintenance' });
    const retired = await Asset.countDocuments({ status: 'Retired' });

    res.status(200).json({
      success: true,
      data: {
        total,
        available,
        assigned,
        maintenance,
        retired
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
