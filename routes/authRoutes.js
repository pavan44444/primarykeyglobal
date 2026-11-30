const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const rateLimit = require('express-rate-limit');
const otpController = require('../controllers/otpController');

const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    message: { message: 'Too many requests. Try again later.' }
});
// Routes
router.post('/send-otp', otpLimiter, otpController.sendOtp);
router.post('/register', otpController.verifyOtp, authController.register);
router.post('/login', authController.login);

module.exports = router;
