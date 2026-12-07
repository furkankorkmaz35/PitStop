/**
 * @file database.js
 * @description PitStop Canlı SQLite Veritabanı Bağlantı ve Şema Yöneticisi
 *
 * Node.js yerleşik `node:sqlite` (DatabaseSync) motorunu kullanarak
 * `database/pitstop.sqlite` dosyasına doğrudan, kalıcı ve anlık erişim sağlar.
 *
 * Neden `PRAGMA journal_mode = DELETE`?
 * Her INSERT, UPDATE ve DELETE işlemi commit edildiği anda doğrudan `pitstop.sqlite`
 * ana dosyasına yazılır; böylece DB Browser for SQLite veya herhangi bir veritabanı
 * istemcisinde yenileme yapıldığında değişiklikler anlık olarak görülür.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(currentDir, '..');

let dbInstance = null;
let activeDbPath = null;

/**
 * Aktif SQLite veritabanı dosyasının tam yolunu döner.
 * Test ortamında `PITSTOP_DB_PATH` ortam değişkeni ile izole dosya kullanılabilir.
 */
export function getDatabasePath() {
  if (process.env.PITSTOP_DB_PATH && process.env.PITSTOP_DB_PATH.trim()) {
    return path.resolve(process.env.PITSTOP_DB_PATH.trim());
  }
  return path.join(projectRoot, 'database', 'pitstop.sqlite');
}

/**
 * Veritabanı tablolarını oluşturur ve ilk kurulumda örnek topluluk kaydını ekler.
 * @param {DatabaseSync} db
 */
function initializeSchema(db) {
  db.exec(`
    PRAGMA journal_mode = DELETE;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS db_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_maintenance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      log_date TEXT NOT NULL,
      vehicle TEXT NOT NULL,
      operation TEXT NOT NULL,
      part TEXT NOT NULL,
      service TEXT NOT NULL DEFAULT 'Özel Servis',
      cost INTEGER NOT NULL CHECK (cost >= 0),
      notes TEXT NOT NULL DEFAULT '',
      author TEXT NOT NULL DEFAULT 'Ziyaretçi Sürücü',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      expires_at TEXT NOT NULL
    );
  `);

  // Başlangıç bakım kaydı yalnızca veritabanı ilk kez hazırlanırken tek sefer eklenir.
  const seeded = db.prepare('SELECT value FROM db_meta WHERE key = ?').get('user_logs_seeded');
  if (!seeded) {
    const existingCount = db.prepare('SELECT COUNT(*) AS count FROM user_maintenance_logs').get().count;
    if (existingCount === 0) {
      db.prepare(`
        INSERT INTO user_maintenance_logs (id, log_date, vehicle, operation, part, service, cost, notes, author, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        101,
        '23.10.2026',
        'Renault Megane 1.5 dCi',
        'Triger Seti & Devirdaim Değişimi',
        'Gates Triger Kayış Seti ve Orijinal Pompa',
        'Özel Servis',
        6200,
        '120.000 km ağır bakımı kapsamında yapıldı. Ses tamamen kesildi, motor çekişi gayet iyi.',
        'Topluluk Üyesi (Ahmet)',
        '2026-10-23 14:30:00',
        '2026-10-23 14:30:00'
      );
    }
    db.prepare('INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)').run('user_logs_seeded', '1');
  }

  // Sunumda hızlı giriş testi için tek seferlik varsayılan üye kaydı (demo@pitstop.com / pitstop123)
  const usersSeeded = db.prepare('SELECT value FROM db_meta WHERE key = ?').get('default_user_seeded');
  if (!usersSeeded) {
    const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    if (userCount === 0) {
      const salt = randomBytes(16).toString('hex');
      const derived = scryptSync('pitstop123', salt, 64).toString('hex');
      db.prepare(`
        INSERT INTO users (name, email, password_hash)
        VALUES (?, ?, ?)
      `).run('PitStop Demo Sürücü', 'demo@pitstop.com', `${salt}:${derived}`);
    }
    db.prepare('INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)').run('default_user_seeded', '1');
  }
}

/**
 * Tekil (singleton) canlı SQLite bağlantısını döner.
 * @returns {DatabaseSync}
 */
export function getDatabase() {
  const targetPath = getDatabasePath();

  if (dbInstance && activeDbPath === targetPath) {
    return dbInstance;
  }

  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors on path switch
    }
    dbInstance = null;
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  dbInstance = new DatabaseSync(targetPath);
  activeDbPath = targetPath;
  initializeSchema(dbInstance);
  return dbInstance;
}

/**
 * Açık SQLite bağlantısını temiz şekilde kapatır (test/shutdown için).
 */
export function closeDatabase() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    activeDbPath = null;
  }
}
