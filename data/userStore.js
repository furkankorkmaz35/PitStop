/**
 * @file userStore.js
 * @description Canlı SQLite Kullanıcı ve Oturum Deposu (`users` ve `user_sessions`)
 *
 * Kayıt Ol (Register), Giriş Yap (Login) ve Oturum Yönetimi (Session) işlemlerini
 * doğrudan `database/pitstop.sqlite` veritabanı üzerinde kalıcı olarak yürütür.
 * Parolalar Node.js yerleşik `scrypt` + rastgele salt ile hash'lenerek saklanır.
 */

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getDatabase } from '../services/database.js';

function formatLocalTimestamp(date = new Date()) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const sec = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${sec}`;
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;

  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;

  return timingSafeEqual(keyBuf, derivedBuf);
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    email: row.email,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

class UserStore {
  findByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return null;
    const db = getDatabase();
    return db.prepare(`
      SELECT id, name, email, password_hash, created_at, updated_at
      FROM users
      WHERE LOWER(email) = LOWER(?)
    `).get(normalized) || null;
  }

  findById(id) {
    const numericId = Number.parseInt(id, 10);
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const db = getDatabase();
    const row = db.prepare(`
      SELECT id, name, email, created_at, updated_at
      FROM users
      WHERE id = ?
    `).get(numericId);
    return mapUser(row);
  }

  countUsers() {
    const db = getDatabase();
    return Number(db.prepare('SELECT COUNT(*) AS count FROM users').get()?.count) || 0;
  }

  /**
   * KAYIT OL (INSERT INTO users): Yeni kullanıcıyı şifre hash'i ile SQLite veritabanına ekler.
   */
  registerUser({ name, email, password }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();

    const existing = this.findByEmail(cleanEmail);
    if (existing) {
      const error = new Error('Bu e-posta adresi ile zaten kayıtlı bir hesap bulunuyor.');
      error.code = 'EMAIL_EXISTS';
      throw error;
    }

    const db = getDatabase();
    const now = formatLocalTimestamp();
    const passwordHash = hashPassword(password);

    const result = db.prepare(`
      INSERT INTO users (name, email, password_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(cleanName, cleanEmail, passwordHash, now, now);

    return this.findById(result.lastInsertRowid);
  }

  /**
   * GİRİŞ DOĞRULAMA: SQLite `users` tablosundan e-posta ve parola hash'ini kontrol eder.
   */
  authenticateUser({ email, password }) {
    const row = this.findByEmail(email);
    if (!row) return null;
    if (!verifyPassword(password, row.password_hash)) return null;
    return mapUser(row);
  }

  /**
   * OTURUM OLUŞTUR (INSERT INTO user_sessions): 24 saat geçerli oturumu SQLite'a yazar.
   */
  createSession(userId, ttlMs = 24 * 60 * 60 * 1000) {
    const db = getDatabase();
    const token = randomBytes(32).toString('hex');
    const now = new Date();
    const expires = new Date(now.getTime() + ttlMs);

    db.prepare(`
      INSERT INTO user_sessions (token, user_id, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(token, Number(userId), formatLocalTimestamp(now), formatLocalTimestamp(expires));

    return token;
  }

  /**
   * OTURUM SORGULA: Cookie token'ına karşılık gelen aktif kullanıcıyı SQLite'tan getirir.
   */
  getUserBySessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    const db = getDatabase();
    const now = formatLocalTimestamp();

    const row = db.prepare(`
      SELECT u.id, u.name, u.email, u.created_at, u.updated_at, s.expires_at
      FROM user_sessions s
      INNER JOIN users u ON u.id = s.user_id
      WHERE s.token = ?
    `).get(token);

    if (!row) return null;
    if (row.expires_at <= now) {
      this.deleteSession(token);
      return null;
    }

    return mapUser(row);
  }

  /**
   * ÇIKIŞ YAP (DELETE FROM user_sessions): Oturumu canlı SQLite veritabanından siler.
   */
  deleteSession(token) {
    if (!token || typeof token !== 'string') return;
    const db = getDatabase();
    db.prepare('DELETE FROM user_sessions WHERE token = ?').run(token);
  }
}

export const userStore = new UserStore();
