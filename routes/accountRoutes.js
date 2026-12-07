import { Router } from 'express';
import { loginPage, login, registerPage, register, logout } from '../controllers/accountController.js';

const router = Router();
router.get('/Login', loginPage);
router.post('/Login', login);
router.get('/Register', registerPage);
router.post('/Register', register);
router.post('/Logout', logout);

export default router;
