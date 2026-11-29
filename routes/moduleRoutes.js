const express = require('express');
const router = express.Router();
const moduleController = require('../controllers/moduleController');

router.get('/tutorial/:id', moduleController.getModulesByTutorial);
router.get('/:id/topics', moduleController.getTopicsByModule);
router.get('/:id', moduleController.getModuleById);

module.exports = router;