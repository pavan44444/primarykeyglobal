const db = require('../config/db');

const isId = (value) => /^[1-9]\d*$/.test(value);

function handle(queryFn) {
  return async (req, res) => {
    if (!isId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid id' });
    }
    try {
      await queryFn(req.params.id, res);
    } catch (err) {
      console.error('Module query failed:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  };
}

exports.getModulesByTutorial = handle(async (tutorialId, res) => {
  const [modules] = await db.query(
    `SELECT m.module_id, m.tutorial_id, m.title, m.slug, m.description, m.module_order,
            (SELECT COUNT(*) FROM topics t
              WHERE t.module_id = m.module_id AND t.is_published = 1) AS concept_count
       FROM modules m
      WHERE m.tutorial_id = ? AND m.is_published = 1
      ORDER BY m.module_order, m.module_id`,
    [tutorialId]
  );
  res.json({ success: true, modules });
});

exports.getModuleById = handle(async (moduleId, res) => {
  const [rows] = await db.query(
    `SELECT m.module_id, m.tutorial_id, m.title, m.description,
            tu.title AS tutorial_title
       FROM modules m
       JOIN tutorials tu ON tu.tutorial_id = m.tutorial_id
      WHERE m.module_id = ? AND m.is_published = 1`,
    [moduleId]
  );
  if (!rows.length) {
    return res.status(404).json({ success: false, message: 'Module not found' });
  }
  res.json({ success: true, module: rows[0] });
});

exports.getTopicsByModule = handle(async (moduleId, res) => {
  const [topics] = await db.query(
    `SELECT t.*
       FROM topics t
       JOIN modules m ON m.module_id = t.module_id
      WHERE t.module_id = ? AND t.is_published = 1 AND m.is_published = 1
      ORDER BY t.topic_order, t.topic_id`,
    [moduleId]
  );
  res.json({ success: true, topics });
});
exports.getCompletedTopics = async (req, res) => {
  if (!isId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid id' });
  }
  try {
    const [rows] = await db.query(
      `SELECT DISTINCT q.topic_id
         FROM quiz_submissions s
         JOIN quizzes q ON q.quiz_id = s.quiz_id
         JOIN topics t ON t.topic_id = q.topic_id
        WHERE s.user_id = ? AND t.module_id = ?`,
      [req.user.id, req.params.id]
    );
    res.json({ success: true, topic_ids: rows.map((r) => r.topic_id) });
  } catch (err) {
    console.error('Completed topics query failed:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};