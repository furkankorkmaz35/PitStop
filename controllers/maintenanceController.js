/**
 * @file maintenanceController.js
 * @description Bakım ve Servis İşlemleri Controller'ı (MVC + Canlı SQLite CRUD)
 *
 * Sorumluluklar:
 * 1. logs (GET /Maintenance/Logs): Sistem kayıtlarını ve canlı SQLite veritabanındaki
 *    (`user_maintenance_logs`) kullanıcı kayıtlarını listeler.
 * 2. createLogPage / createLogSubmit (GET/POST /Maintenance/Create): Yeni bakım kaydı EKLEME (INSERT).
 * 3. editLogPage / editLogSubmit (GET/POST /Maintenance/Edit/:id): Mevcut bakım kaydını GÜNCELLEME (UPDATE).
 * 4. deleteLogSubmit (POST /Maintenance/Delete/:id): Mevcut bakım kaydını SİLME (DELETE).
 * 5. api* (/api/maintenance/user-logs): Canlı veritabanı izleyici ve AJAX istemcileri için RESTful JSON CRUD.
 * 6. guide & downloadLogPdf / downloadUserLogPdf: DIY rehberi ve resmi PDF servis raporu.
 */

import { maintenanceLogs, guides } from '../data/demoData.js';
import { userLogStore } from '../data/userLogStore.js';
import { generateMaintenancePdf } from '../services/pdfService.js';

const OPERATION_OPTIONS = [
  'Periyodik Bakım',
  'Ön / Arka Fren Balata & Disk Değişimi',
  'Triger Kayış & Devirdaim Seti',
  'Motor Yağı ve Filtre Değişimi',
  'Akü Değişimi & Şarj Kontrolü',
  'Alt Takım, Rot-Balans ve Süspansiyon',
  'Klima Gazı & Polen Filtresi Dezenfeksiyonu',
  'Şanzıman Yağı & Debriyaj Baskı Balata',
  'Soğutma Sistemi & Antifriz Yenileme',
  'Genel Kontrol & Diğer Onarımlar'
];

const SERVICE_OPTIONS = [
  'Özel Servis',
  'Yetkili Servis',
  'Bağımsız Usta',
  'Kendim Yaptım (DIY Garaj)',
  'Lastik & Rot-Balans Servisi'
];

function buildOptionsWithCurrent(baseOptions, currentValue) {
  const clean = typeof currentValue === 'string' ? currentValue.trim() : '';
  if (clean && !baseOptions.includes(clean)) {
    return [clean, ...baseOptions];
  }
  return baseOptions;
}

function sanitizeReturnTo(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '';
  return trimmed;
}

function validateLogPayload(body = {}) {
  const vehicle = typeof body.vehicle === 'string' ? body.vehicle : '';
  const operation = typeof body.operation === 'string' ? body.operation : '';
  const part = typeof body.part === 'string' ? body.part : '';
  const service = typeof body.service === 'string' ? body.service : SERVICE_OPTIONS[0];
  const date = typeof body.date === 'string' ? body.date : '';
  const notes = typeof body.notes === 'string' ? body.notes : '';
  const rawCost = body.cost;

  const errors = {};

  if (!vehicle || vehicle.trim().length < 2) {
    errors.vehicle = 'Lütfen geçerli bir araç marka ve modeli giriniz (Örn: Volkswagen Golf 1.6 TDI).';
  }
  if (!operation || operation.trim().length < 2) {
    errors.operation = 'Lütfen yapılan bakım veya işlem türünü seçiniz.';
  }
  if (!part || part.trim().length < 2) {
    errors.part = 'Lütfen kullanılan parça veya malzeme bilgisini belirtiniz.';
  }
  const numericCost = Number(rawCost);
  if (rawCost === '' || rawCost === null || rawCost === undefined || Number.isNaN(numericCost) || numericCost <= 0) {
    errors.cost = 'Lütfen 0\'dan büyük geçerli bir bakım maliyeti (₺) giriniz.';
  }

  return {
    errors,
    numericCost,
    fields: { vehicle, operation, part, service, cost: rawCost, date, notes }
  };
}

/**
 * Bakım kayıtları listeleme sayfası (/Maintenance/Logs).
 * Canlı SQLite veritabanındaki kullanıcı kayıtlarını ve veritabanı özetini anlık olarak sunar.
 */
export function logs(req, res) {
  const totalCost = maintenanceLogs.reduce((total, log) => total + log.cost, 0);
  const userLogs = userLogStore.getAllUserLogs();
  const dbInfo = userLogStore.getDatabaseInfo();

  const success = req.query.success === '1';
  const action = typeof req.query.action === 'string' ? req.query.action : (success ? 'created' : '');
  const affectedVehicle = typeof req.query.vehicle === 'string' ? req.query.vehicle : '';
  const affectedId = typeof req.query.id === 'string' ? req.query.id : '';
  const notFound = req.query.error === 'notfound';

  res.render('maintenance/logs', {
    title: 'Bakım Kayıtları',
    logs: maintenanceLogs,
    totalCost,
    userLogs,
    dbInfo,
    success,
    action,
    addedVehicle: affectedVehicle,
    affectedVehicle,
    affectedId,
    notFound
  });
}

/**
 * EKLEME SAYFASI (GET /Maintenance/Create): HtmlHelpers tabanlı yeni bakım kaydı formu.
 */
export function createLogPage(req, res) {
  const defaultVehicle = typeof req.query.vehicle === 'string' ? req.query.vehicle.trim() : '';

  res.render('maintenance/create', {
    title: 'Yeni Bakım Kaydı Ekle',
    errors: {},
    model: {
      vehicle: defaultVehicle,
      operation: OPERATION_OPTIONS[0],
      part: '',
      service: SERVICE_OPTIONS[0],
      cost: '',
      date: '',
      notes: ''
    },
    operationOptions: OPERATION_OPTIONS,
    serviceOptions: SERVICE_OPTIONS,
    dbInfo: userLogStore.getDatabaseInfo()
  });
}

/**
 * EKLEME İŞLEMİ (POST /Maintenance/Create): Canlı SQLite veritabanına INSERT yapar.
 */
export function createLogSubmit(req, res) {
  const { errors, numericCost, fields } = validateLogPayload(req.body);

  if (Object.keys(errors).length > 0) {
    return res.status(400).render('maintenance/create', {
      title: 'Yeni Bakım Kaydı Ekle',
      errors,
      model: fields,
      operationOptions: buildOptionsWithCurrent(OPERATION_OPTIONS, fields.operation),
      serviceOptions: buildOptionsWithCurrent(SERVICE_OPTIONS, fields.service),
      dbInfo: userLogStore.getDatabaseInfo()
    });
  }

  const authorName = res.locals.currentUser ? res.locals.currentUser.name : 'Ziyaretçi Sürücü';
  const savedLog = userLogStore.addUserLog({
    ...fields,
    cost: numericCost,
    author: authorName
  });

  return res.redirect(
    `/Maintenance/Logs?success=1&action=created&id=${savedLog.id}&vehicle=${encodeURIComponent(savedLog.vehicle)}#user-logs-section`
  );
}

/**
 * GÜNCELLEME SAYFASI (GET /Maintenance/Edit/:id): Canlı SQLite kaydını HtmlHelpers formuna doldurur.
 */
export function editLogPage(req, res) {
  const existing = userLogStore.getUserLogById(req.params.id);
  if (!existing) {
    return res.status(404).redirect('/Maintenance/Logs?error=notfound#user-logs-section');
  }

  const returnTo = sanitizeReturnTo(req.query.returnTo);

  res.render('maintenance/edit', {
    title: `Bakım Kaydını Güncelle (#${existing.id})`,
    errors: {},
    model: existing,
    operationOptions: buildOptionsWithCurrent(OPERATION_OPTIONS, existing.operation),
    serviceOptions: buildOptionsWithCurrent(SERVICE_OPTIONS, existing.service),
    returnTo,
    dbInfo: userLogStore.getDatabaseInfo()
  });
}

/**
 * GÜNCELLEME İŞLEMİ (POST /Maintenance/Edit/:id): Canlı SQLite veritabanında UPDATE yapar.
 */
export function editLogSubmit(req, res) {
  const existing = userLogStore.getUserLogById(req.params.id);
  if (!existing) {
    return res.status(404).redirect('/Maintenance/Logs?error=notfound#user-logs-section');
  }

  const returnTo = sanitizeReturnTo(req.body.returnTo);
  const { errors, numericCost, fields } = validateLogPayload(req.body);

  if (Object.keys(errors).length > 0) {
    return res.status(400).render('maintenance/edit', {
      title: `Bakım Kaydını Güncelle (#${existing.id})`,
      errors,
      model: { ...existing, ...fields },
      operationOptions: buildOptionsWithCurrent(OPERATION_OPTIONS, fields.operation),
      serviceOptions: buildOptionsWithCurrent(SERVICE_OPTIONS, fields.service),
      returnTo,
      dbInfo: userLogStore.getDatabaseInfo()
    });
  }

  const updatedLog = userLogStore.updateUserLog(existing.id, {
    ...fields,
    cost: numericCost
  });

  if (returnTo) {
    return res.redirect(returnTo);
  }

  return res.redirect(
    `/Maintenance/Logs?success=1&action=updated&id=${updatedLog.id}&vehicle=${encodeURIComponent(updatedLog.vehicle)}#user-logs-section`
  );
}

/**
 * SİLME İŞLEMİ (POST /Maintenance/Delete/:id): Canlı SQLite veritabanından DELETE yapar.
 */
export function deleteLogSubmit(req, res) {
  const deletedLog = userLogStore.deleteUserLog(req.params.id);
  if (!deletedLog) {
    return res.status(404).redirect('/Maintenance/Logs?error=notfound#user-logs-section');
  }

  const returnTo = sanitizeReturnTo(req.body?.returnTo);
  if (returnTo) {
    return res.redirect(returnTo);
  }

  return res.redirect(
    `/Maintenance/Logs?success=1&action=deleted&id=${deletedLog.id}&vehicle=${encodeURIComponent(deletedLog.vehicle)}#user-logs-section`
  );
}

/**
 * DIY Bakım rehberlerini listeler.
 */
export function guide(req, res) {
  res.render('maintenance/guide', { title: 'DIY Rehber', guides });
}

/**
 * Örnek sistem bakım kaydı için resmi PDF servis raporu indirir.
 */
export function downloadLogPdf(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  const log = maintenanceLogs.find(l => l.id === id);

  if (!log) {
    return res.status(404).redirect('/Maintenance/Logs');
  }

  const safeVehicle = log.vehicle.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `PitStop-Bakim-Kaydi-${log.id}-${safeVehicle}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);

  generateMaintenancePdf(log, res);
}

/**
 * Canlı SQLite veritabanındaki kullanıcı bakım kaydı için PDF servis raporu indirir.
 */
export function downloadUserLogPdf(req, res) {
  const log = userLogStore.getUserLogById(req.params.id);

  if (!log) {
    return res.status(404).redirect('/Maintenance/Logs?error=notfound#user-logs-section');
  }

  const safeVehicle = log.vehicle.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `PitStop-Canli-Kayit-${log.id}-${safeVehicle}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);

  generateMaintenancePdf(log, res);
}

/**
 * REST API (GET /api/maintenance/user-logs): Canlı SQLite tablosundaki tüm kayıtları JSON döner.
 */
export function apiListUserLogs(req, res) {
  const userLogs = userLogStore.getAllUserLogs();
  const dbInfo = userLogStore.getDatabaseInfo();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.json({
    success: true,
    dbInfo,
    count: userLogs.length,
    logs: userLogs
  });
}

/**
 * REST API (GET /api/maintenance/user-logs/:id): Canlı SQLite'dan tek kayıt döner.
 */
export function apiGetUserLog(req, res) {
  const log = userLogStore.getUserLogById(req.params.id);
  if (!log) {
    return res.status(404).json({ success: false, error: 'Bakım kaydı bulunamadı.' });
  }
  return res.json({ success: true, log, dbInfo: userLogStore.getDatabaseInfo() });
}

/**
 * REST API (POST /api/maintenance/user-logs): Canlı SQLite veritabanına INSERT yapar.
 */
export function apiCreateUserLog(req, res) {
  const { errors, numericCost, fields } = validateLogPayload(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ success: false, errors });
  }

  const authorName = res.locals.currentUser
    ? res.locals.currentUser.name
    : (typeof req.body?.author === 'string' && req.body.author.trim() ? req.body.author.trim() : 'Ziyaretçi Sürücü');

  const log = userLogStore.addUserLog({
    ...fields,
    cost: numericCost,
    author: authorName
  });

  return res.status(201).json({
    success: true,
    action: 'INSERT',
    log,
    dbInfo: userLogStore.getDatabaseInfo()
  });
}

/**
 * REST API (PUT /api/maintenance/user-logs/:id): Canlı SQLite veritabanında UPDATE yapar.
 */
export function apiUpdateUserLog(req, res) {
  const existing = userLogStore.getUserLogById(req.params.id);
  if (!existing) {
    return res.status(404).json({ success: false, error: 'Güncellenecek bakım kaydı bulunamadı.' });
  }

  const { errors, numericCost, fields } = validateLogPayload(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ success: false, errors });
  }

  const log = userLogStore.updateUserLog(existing.id, {
    ...fields,
    cost: numericCost
  });

  return res.json({
    success: true,
    action: 'UPDATE',
    log,
    dbInfo: userLogStore.getDatabaseInfo()
  });
}

/**
 * REST API (DELETE /api/maintenance/user-logs/:id): Canlı SQLite veritabanından DELETE yapar.
 */
export function apiDeleteUserLog(req, res) {
  const deleted = userLogStore.deleteUserLog(req.params.id);
  if (!deleted) {
    return res.status(404).json({ success: false, error: 'Silinecek bakım kaydı bulunamadı.' });
  }

  return res.json({
    success: true,
    action: 'DELETE',
    deleted,
    dbInfo: userLogStore.getDatabaseInfo()
  });
}
