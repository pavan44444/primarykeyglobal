const express = require('express');
const router = express.Router();
const moduleController = require('../controllers/moduleController');

router.get('/tutorial/:id', moduleController.getModulesByTutorial);
router.get('/:id/topics', moduleController.getTopicsByModule);
router.get('/:id', moduleController.getModuleById);
const authMiddleware = require('../middleware/authMiddleware');
router.get('/:id/completed', authMiddleware, moduleController.getCompletedTopics);
module.exports = router;