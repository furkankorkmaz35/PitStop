/**
 * @file accountController.js
 * @description Canlı SQLite Tabanlı Üyelik (Register / Login / Logout) Controller'ı
 *
 * Kullanıcı hesapları `database/pitstop.sqlite` içindeki `users` tablosunda (scrypt hash'li),
 * aktif oturumlar ise `user_sessions` tablosunda kalıcı olarak tutulur.
 */

import { userStore } from '../data/userStore.js';

const cookieName = 'pitstop_session';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sessionToken(req) {
  const cookie = req.headers.cookie
    ?.split(';')
    .map(part => part.trim())
    .find(part => part.startsWith(`${cookieName}=`));
  return cookie ? decodeURIComponent(cookie.slice(cookieName.length + 1)) : '';
}

function setSessionCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    `${cookieName}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`
  );
}

function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

/**
 * Her istekte cookie token'ını canlı SQLite `user_sessions` + `users` tablolarından doğrular
 * ve aktif kullanıcıyı `res.locals.currentUser` içine bağlar.
 */
export function attachDemoUser(req, res, next) {
  const token = sessionToken(req);
  res.locals.currentUser = token ? userStore.getUserBySessionToken(token) : null;
  next();
}

/**
 * GET /Account/Login — Giriş sayfası (veya oturum açıksa üye profili)
 */
export function loginPage(req, res) {
  res.render('account/login', {
    title: res.locals.currentUser ? 'Hesabım' : 'Giriş Yap',
    error: '',
    email: '',
    welcome: req.query.welcome === '1' && Boolean(res.locals.currentUser),
    registered: req.query.registered === '1' && Boolean(res.locals.currentUser),
    userCount: userStore.countUsers()
  });
}

/**
 * POST /Account/Login — SQLite `users` tablosundan kimlik doğrular ve oturum açar.
 */
export function login(req, res) {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!EMAIL_REGEX.test(email) || password.length < 6) {
    return res.status(400).render('account/login', {
      title: 'Giriş Yap',
      error: 'Lütfen geçerli bir e-posta ve en az 6 karakterli parola girin.',
      email,
      welcome: false,
      registered: false,
      userCount: userStore.countUsers()
    });
  }

  const user = userStore.authenticateUser({ email, password });
  if (!user) {
    return res.status(401).render('account/login', {
      title: 'Giriş Yap',
      error: 'E-posta veya parola hatalı. Hesabınız yoksa hemen kayıt olabilirsiniz.',
      email,
      welcome: false,
      registered: false,
      userCount: userStore.countUsers()
    });
  }

  const token = userStore.createSession(user.id);
  setSessionCookie(res, token);
  return res.redirect('/Account/Login?welcome=1');
}

/**
 * GET /Account/Register — Yeni üye kayıt formu (HtmlHelpers ile)
 */
export function registerPage(req, res) {
  if (res.locals.currentUser) {
    return res.redirect('/Account/Login');
  }

  return res.render('account/register', {
    title: 'Kayıt Ol',
    errors: {},
    model: { name: '', email: '' },
    userCount: userStore.countUsers()
  });
}

/**
 * POST /Account/Register — Yeni kullanıcıyı canlı SQLite `users` tablosuna kaydeder ve oturum açar.
 */
export function register(req, res) {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';

  const errors = {};

  if (name.length < 2) {
    errors.name = 'Lütfen en az 2 karakterli ad soyad veya kullanıcı adı girin.';
  }
  if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Lütfen geçerli bir e-posta adresi girin.';
  } else if (userStore.findByEmail(email)) {
    errors.email = 'Bu e-posta adresi ile zaten kayıtlı bir kullanıcı bulunuyor.';
  }
  if (password.length < 6) {
    errors.password = 'Parola en az 6 karakter olmalıdır.';
  }
  if (password !== confirmPassword) {
    errors.confirmPassword = 'Parolalar birbiriyle eşleşmiyor.';
  }

  if (Object.keys(errors).length > 0) {
    return res.status(400).render('account/register', {
      title: 'Kayıt Ol',
      errors,
      model: { name, email },
      userCount: userStore.countUsers()
    });
  }

  const createdUser = userStore.registerUser({ name, email, password });
  const token = userStore.createSession(createdUser.id);
  setSessionCookie(res, token);
  return res.redirect('/Account/Login?welcome=1&registered=1');
}

/**
 * POST /Account/Logout — Oturumu canlı SQLite `user_sessions` tablosundan siler.
 */
export function logout(req, res) {
  const token = sessionToken(req);
  if (token) {
    userStore.deleteSession(token);
  }
  clearSessionCookie(res);
  return res.redirect('/');
}
