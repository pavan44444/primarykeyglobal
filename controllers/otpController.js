const crypto = require('crypto');
const db = require('../config/db');

const MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const validEmail = (email) => email.length <= 150 && EMAIL_RE.test(email);

const hashOtp = (key, otp) =>
    crypto.createHmac('sha256', process.env.JWT_SECRET || 'your_jwt_secret')
        .update(`${key}:${otp}`)
        .digest('hex');

async function sendMail(to, otp) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            'api-key': process.env.BREVO_API_KEY,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            sender: { name: 'Primary Key', email: process.env.MAIL_FROM },
            to: [{ email: to }],
            subject: 'Your Primary Key verification code',
            htmlContent: `<p>Your verification code is:</p>
                <h2 style="letter-spacing:4px">${otp}</h2>
                <p>It expires in 10 minutes. If you didn't request it, ignore this email.</p>`
        }),
        signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
}

exports.sendOtp = async (req, res) => {
    const email = clean(req.body.email);
    const key = email.toLowerCase();

    if (!validEmail(email)) {
        return res.status(400).json({ message: 'Enter a valid email address' });
    }

    try {
        const [users] = await db.query('SELECT user_id FROM users WHERE LOWER(email) = ?', [key]);
        if (users.length) return res.status(400).json({ message: 'Email already registered' });

        const [recent] = await db.query(
            `SELECT email FROM email_otps
             WHERE email = ? AND last_sent_at > DATE_SUB(NOW(), INTERVAL 60 SECOND)`,
            [key]
        );
        if (recent.length) {
            return res.status(429).json({ message: 'Wait a minute before requesting another code' });
        }

        const otp = String(crypto.randomInt(100000, 1000000));

        await db.query(
            `INSERT INTO email_otps (email, otp_hash, expires_at, attempts, last_sent_at)
             VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE), 0, NOW())
             ON DUPLICATE KEY UPDATE
               otp_hash = VALUES(otp_hash), expires_at = VALUES(expires_at),
               attempts = 0, last_sent_at = VALUES(last_sent_at)`,
            [key, hashOtp(key, otp)]
        );

        try {
            await sendMail(email, otp);
        } catch (mailError) {
            await db.query('DELETE FROM email_otps WHERE email = ?', [key]);
            throw mailError;
        }

        res.json({ message: 'Code sent. Check your inbox and spam folder.' });
    } catch (err) {
        console.error('Send OTP failed:', err.message);
        res.status(500).json({ message: 'Could not send the code' });
    }
};

// Runs before register: only a correct, unexpired code gets through
exports.verifyOtp = async (req, res, next) => {
    const name = clean(req.body.name);
    const email = clean(req.body.email);
    const otp = clean(req.body.otp);
    const { password } = req.body;
    const key = email.toLowerCase();

    if (!name || !validEmail(email) || typeof password !== 'string' || password.length < 6) {
        return res.status(400).json({
            message: 'Enter your name, a valid email and a password of at least 6 characters'
        });
    }
    if (!/^\d{6}$/.test(otp)) {
        return res.status(400).json({ message: 'Enter the 6-digit code' });
    }

    try {
        // count the attempt first, so parallel guesses can't exceed the limit
        const [attempt] = await db.query(
            `UPDATE email_otps SET attempts = attempts + 1
             WHERE email = ? AND attempts < ? AND expires_at > NOW()`,
            [key, MAX_ATTEMPTS]
        );
        if (!attempt.affectedRows) {
            return res.status(400).json({ message: 'Code expired or too many attempts. Request a new code.' });
        }

        // deleting on match makes the code single-use
        const [used] = await db.query(
            'DELETE FROM email_otps WHERE email = ? AND otp_hash = ?',
            [key, hashOtp(key, otp)]
        );
        if (!used.affectedRows) return res.status(400).json({ message: 'Incorrect code' });

        req.body.name = name;
        req.body.email = email;
        next();
    } catch (err) {
        console.error('Verify OTP failed:', err.message);
        res.status(500).json({ message: 'Server error' });
    }
};