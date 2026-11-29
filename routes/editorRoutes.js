const express = require('express');
const multer = require('multer');
const authMiddleware = require('../middleware/authMiddleware');
const editor = require('../controllers/editorController');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    cb(null, ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype))
});

function singleImage(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Image must be under 5 MB' : 'Upload failed';
    res.status(400).json({ success: false, message });
  });
}

router.use(authMiddleware, editor.requireAdmin);

router.get('/articles/:topicId', editor.getArticle);
router.put('/articles/:topicId', express.json({ limit: '1mb' }), editor.saveArticle);
router.post('/images', singleImage, editor.uploadImage);

module.exports = router;