const db = require('../config/db');
const cloudinary = require('cloudinary').v2; // reads CLOUDINARY_URL
const sanitizeHtml = require('sanitize-html');

const isId = (value) => /^[1-9]\d*$/.test(value);

const SANITIZE = {
  allowedTags: ['h1', 'h2', 'h3', 'p', 'br', 'strong', 'em', 'u', 's', 'a', 'img',
    'ul', 'ol', 'li', 'blockquote', 'pre', 'code'],
  allowedAttributes: { a: ['href', 'target', 'rel'], img: ['src', 'alt'], pre: ['data-language'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['https'] }
};

function fail(res, status, message) {
  return res.status(status).json({ success: false, message });
}

async function findArticle(topicId) {
  const [rows] = await db.query(
    `SELECT article_id, title, content, is_published
       FROM articles WHERE topic_id = ?
      ORDER BY article_order, article_id LIMIT 1`,
    [topicId]
  );
  return rows[0] || null;
}

// Checks the role in the database, not only the token
exports.requireAdmin = async (req, res, next) => {
  try {
    const [rows] = await db.query('SELECT role FROM users WHERE user_id = ?', [req.user.id]);
    if (!rows.length || rows[0].role !== 'admin') return fail(res, 403, 'Admins only');
    next();
  } catch (err) {
    console.error('Admin check failed:', err);
    fail(res, 500, 'Server error');
  }
};

exports.getArticle = async (req, res) => {
  if (!isId(req.params.topicId)) return fail(res, 400, 'Invalid topic id');
  try {
    res.json({ success: true, article: await findArticle(req.params.topicId) });
  } catch (err) {
    console.error('Load article failed:', err);
    fail(res, 500, 'Could not load article');
  }
};

exports.saveArticle = async (req, res) => {
  const { topicId } = req.params;
  const { title, content, is_published } = req.body || {};

  if (!isId(topicId)) return fail(res, 400, 'Invalid topic id');
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 255) {
    return fail(res, 400, 'Title is required (max 255 characters)');
  }
  if (typeof content !== 'string') return fail(res, 400, 'Content is required');

  const clean = sanitizeHtml(content, SANITIZE);
  if (!clean.replace(/<(?!img)[^>]*>/g, '').trim()) return fail(res, 400, 'Article is empty');

  const published = is_published ? 1 : 0;

  try {
    const [topic] = await db.query('SELECT topic_id FROM topics WHERE topic_id = ?', [topicId]);
    if (!topic.length) return fail(res, 404, 'Concept not found');

    const existing = await findArticle(topicId);
    if (existing) {
      await db.query(
        `UPDATE articles SET title = ?, content = ?, is_published = ?, updated_at = NOW()
          WHERE article_id = ?`,
        [title.trim(), clean, published, existing.article_id]
      );
    } else {
      await db.query(
        `INSERT INTO articles
           (topic_id, title, content, article_order, is_published, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, NOW(), NOW())`,
        [topicId, title.trim(), clean, published]
      );
    }
    res.json({ success: true, updated: Boolean(existing) });
  } catch (err) {
    console.error('Save article failed:', err);
    fail(res, 500, 'Could not save article');
  }
};

exports.uploadImage = (req, res) => {
  if (!req.file) return fail(res, 400, 'Choose a JPG, PNG, WEBP or GIF image');

  const stream = cloudinary.uploader.upload_stream(
    { folder: 'primarykey/articles', resource_type: 'image' },
    (err, result) => {
      if (err) {
        console.error('Image upload failed:', err);
        return fail(res, 500, 'Image upload failed');
      }
      res.json({ success: true, url: result.secure_url });
    }
  );
  stream.end(req.file.buffer);
};