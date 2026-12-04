/**
 * @file maintenanceRoutes.js
 * @description Bakım ve Servis Rotaları (Tam Canlı SQLite CRUD)
 *
 * MVC Rotaları:
 * - GET  /Maintenance/Logs             -> Bakım kayıtları listeleme ve canlı DB izleyici
 * - GET  /Maintenance/Create           -> Yeni bakım kaydı formu (EKLEME - INSERT)
 * - POST /Maintenance/Create           -> Yeni kaydı canlı SQLite veritabanına yaz
 * - GET  /Maintenance/Edit/:id         -> Bakım kaydı güncelleme formu (GÜNCELLEME - UPDATE)
 * - POST /Maintenance/Edit/:id         -> Kaydı canlı SQLite veritabanında güncelle
 * - POST /Maintenance/Delete/:id       -> Kaydı canlı SQLite veritabanından sil (SİLME - DELETE)
 * - GET  /Maintenance/UserLogs/:id/pdf -> Canlı SQLite bakım kaydı PDF raporu
 * - GET  /Maintenance/Logs/:id/pdf     -> Örnek sistem bakım kaydı PDF raporu
 * - GET  /Maintenance/Guide            -> DIY bakım rehberleri
 */

import { Router } from 'express';
import {
  logs,
  guide,
  downloadLogPdf,
  downloadUserLogPdf,
  createLogPage,
  createLogSubmit,
  editLogPage,
  editLogSubmit,
  deleteLogSubmit
} from '../controllers/maintenanceController.js';

const router = Router();

// EKLEME (Create / INSERT)
router.get(['/Create', '/New'], createLogPage);
router.post(['/Create', '/New'], createLogSubmit);

// GÜNCELLEME (Edit / UPDATE)
router.get('/Edit/:id', editLogPage);
router.post('/Edit/:id', editLogSubmit);

// SİLME (Delete / DELETE)
router.post('/Delete/:id', deleteLogSubmit);

// Canlı SQLite kullanıcı kaydı PDF dökümü
router.get('/UserLogs/:id/pdf', downloadUserLogPdf);

// Bakım kayıtları listesi ve sistem kaydı PDF dökümü
router.get('/Logs/:id/pdf', downloadLogPdf);
router.get(['/', '/Logs', '/Logs/:id'], logs);

// DIY bakım rehberi rotaları
router.get(['/Guide', '/Guide/:id'], guide);

export default router;
