/**
 * @file userLogStore.js
 * @description Canlı SQLite Bakım Kaydı Deposu (SQLite Repository)
 *
 * Kullanıcının site üzerindeki formlar (HtmlHelpers) veya REST API aracılığıyla
 * yaptığı tüm Ekleme (INSERT), Güncelleme (UPDATE) ve Silme (DELETE) işlemlerini
 * doğrudan canlı SQLite veritabanına (`database/pitstop.sqlite` -> `user_maintenance_logs`)
 * anlık olarak yazar ve okur.
 */

import path from 'node:path';
import { getDatabase, getDatabasePath } from '../services/database.js';

function formatTodayDate() {
  const now = new Date();
  return `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;
}

function formatLocalTimestamp(date = new Date()) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const sec = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${sec}`;
}

/**
 * SQLite satırını uygulama model nesnesine dönüştürür.
 * @param {Object|undefined} row
 * @returns {Object|null}
 */
function mapRowToLog(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    date: row.log_date,
    vehicle: row.vehicle,
    operation: row.operation,
    part: row.part,
    service: row.service,
    cost: Number(row.cost) || 0,
    notes: row.notes || '',
    author: row.author || 'Ziyaretçi Sürücü',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

class UserLogStore {
  /**
   * Canlı SQLite veritabanındaki tüm kullanıcı bakım kayıtlarını en yeniden en eskiye döner.
   * @returns {Array<Object>}
   */
  getAllUserLogs() {
    const db = getDatabase();
    const rows = db.prepare(`
      SELECT id, log_date, vehicle, operation, part, service, cost, notes, author, created_at, updated_at
      FROM user_maintenance_logs
      ORDER BY id DESC
    `).all();
    return rows.map(mapRowToLog);
  }

  /**
   * ID değerine göre tekil bakım kaydını canlı SQLite veritabanından getirir.
   * @param {number|string} id
   * @returns {Object|null}
   */
  getUserLogById(id) {
    const numericId = Number.parseInt(id, 10);
    if (!Number.isInteger(numericId) || numericId <= 0) return null;

    const db = getDatabase();
    const row = db.prepare(`
      SELECT id, log_date, vehicle, operation, part, service, cost, notes, author, created_at, updated_at
      FROM user_maintenance_logs
      WHERE id = ?
    `).get(numericId);
    return mapRowToLog(row);
  }

  /**
   * En son eklenen N adet kullanıcı kaydını döner (ViewComponent'ler için kullanılır).
   * @param {number} limit
   * @returns {Array<Object>}
   */
  getRecentUserLogs(limit = 3) {
    const safeLimit = Math.max(1, Number.parseInt(limit, 10) || 3);
    const db = getDatabase();
    const rows = db.prepare(`
      SELECT id, log_date, vehicle, operation, part, service, cost, notes, author, created_at, updated_at
      FROM user_maintenance_logs
      ORDER BY id DESC
      LIMIT ?
    `).all(safeLimit);
    return rows.map(mapRowToLog);
  }

  /**
   * Belirtilen marka ve modele ait kullanıcı bakım kayıtlarını canlı veritabanından filtreler.
   * @param {string} brand
   * @param {string} model
   * @returns {Array<Object>}
   */
  getUserLogsByVehicle(brand = '', model = '') {
    const brandTerm = brand.trim().toLowerCase();
    const modelTerm = model.trim().toLowerCase();
    const allLogs = this.getAllUserLogs();

    return allLogs.filter(log => {
      const v = log.vehicle.toLowerCase();
      return (brandTerm && v.includes(brandTerm) && modelTerm && v.includes(modelTerm)) ||
             (modelTerm && v.includes(modelTerm));
    });
  }

  /**
   * EKLEME (INSERT): Yeni bakım kaydını doğrudan canlı SQLite veritabanına ekler.
   * @param {Object} data
   * @returns {Object} Veritabanına kaydedilen yeni kayıt
   */
  addUserLog({ vehicle, operation, part, service, cost, date, notes, author }) {
    const db = getDatabase();
    const timestamp = formatLocalTimestamp();
    const formattedDate = date && String(date).trim()
      ? String(date).trim()
      : formatTodayDate();

    const cleanVehicle = String(vehicle || '').trim();
    const cleanOperation = String(operation || '').trim();
    const cleanPart = String(part || '').trim();
    const cleanService = String(service || 'Özel Servis').trim() || 'Özel Servis';
    const cleanCost = Math.max(0, Math.round(Number(cost) || 0));
    const cleanNotes = String(notes || '').trim() || 'Kullanıcı tarafından ek açıklama belirtilmedi.';
    const cleanAuthor = String(author || 'Ziyaretçi Sürücü').trim() || 'Ziyaretçi Sürücü';

    const result = db.prepare(`
      INSERT INTO user_maintenance_logs (log_date, vehicle, operation, part, service, cost, notes, author, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      formattedDate,
      cleanVehicle,
      cleanOperation,
      cleanPart,
      cleanService,
      cleanCost,
      cleanNotes,
      cleanAuthor,
      timestamp,
      timestamp
    );

    return this.getUserLogById(result.lastInsertRowid);
  }

  /**
   * GÜNCELLEME (UPDATE): Mevcut bakım kaydını canlı SQLite veritabanında günceller.
   * @param {number|string} id
   * @param {Object} data
   * @returns {Object|null} Güncellenen kayıt veya kayıt bulunamazsa null
   */
  updateUserLog(id, { vehicle, operation, part, service, cost, date, notes }) {
    const existing = this.getUserLogById(id);
    if (!existing) return null;

    const db = getDatabase();
    const timestamp = formatLocalTimestamp();
    const formattedDate = date && String(date).trim()
      ? String(date).trim()
      : existing.date;

    const cleanVehicle = String(vehicle || '').trim();
    const cleanOperation = String(operation || '').trim();
    const cleanPart = String(part || '').trim();
    const cleanService = String(service || 'Özel Servis').trim() || 'Özel Servis';
    const cleanCost = Math.max(0, Math.round(Number(cost) || 0));
    const cleanNotes = String(notes || '').trim() || 'Kullanıcı tarafından ek açıklama belirtilmedi.';

    db.prepare(`
      UPDATE user_maintenance_logs
      SET log_date = ?,
          vehicle = ?,
          operation = ?,
          part = ?,
          service = ?,
          cost = ?,
          notes = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      formattedDate,
      cleanVehicle,
      cleanOperation,
      cleanPart,
      cleanService,
      cleanCost,
      cleanNotes,
      timestamp,
      existing.id
    );

    return this.getUserLogById(existing.id);
  }

  /**
   * SİLME (DELETE): Belirtilen ID'ye sahip bakım kaydını canlı SQLite veritabanından kalıcı olarak siler.
   * @param {number|string} id
   * @returns {Object|null} Silinen kayıt bilgisi veya bulunamazsa null
   */
  deleteUserLog(id) {
    const existing = this.getUserLogById(id);
    if (!existing) return null;

    const db = getDatabase();
    db.prepare('DELETE FROM user_maintenance_logs WHERE id = ?').run(existing.id);
    return existing;
  }

  /**
   * Canlı veritabanı bağlantı ve tablo özet bilgilerini döner (sunumda canlı kanıt için).
   * @returns {Object}
   */
  getDatabaseInfo() {
    const db = getDatabase();
    const fullPath = getDatabasePath();
    const summary = db.prepare(`
      SELECT
        COUNT(*) AS rowCount,
        COALESCE(SUM(cost), 0) AS totalCost,
        MAX(updated_at) AS lastUpdatedAt
      FROM user_maintenance_logs
    `).get();

    const journal = db.prepare('PRAGMA journal_mode').get();

    return {
      engine: 'SQLite (node:sqlite)',
      fileName: path.basename(fullPath),
      relativePath: path.relative(process.cwd(), fullPath).replace(/\\/g, '/'),
      tableName: 'user_maintenance_logs',
      journalMode: (journal?.journal_mode || 'delete').toUpperCase(),
      rowCount: Number(summary?.rowCount) || 0,
      totalCost: Number(summary?.totalCost) || 0,
      lastUpdatedAt: summary?.lastUpdatedAt || null,
      checkedAt: formatLocalTimestamp()
    };
  }
}

export const userLogStore = new UserLogStore();
