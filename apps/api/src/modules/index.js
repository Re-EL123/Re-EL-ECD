'use strict';

const modules = [
  require('./auth'),
  require('./access'),
  require('./platform'),
  require('./organisation'),
  require('./fraud'),
  require('./media'),
  require('./learners'),
  require('./admissions'),
  require('./curriculum'),
  require('./learning-modules'),
  require('./assessments'),
  require('./attendance'),
  require('./staff'),
  require('./forms'),
  require('./communications'),
  require('./finance'),
  require('./safety'),
  require('./operations'),
  require('./parent'),
  require('./billing'),
  require('./exports'),
  require('./templates'),
  require('./documents'),
  require('./push'),
  require('./morning'),
  require('./gate'),
  require('./whiteboards'),
  require('./books'),
  require('./interactions'),
  require('./corrections'),
  require('./telemetry'),
  require('./data-exports'),
  require('./backups'),
  require('./ads')
];

function register(router) {
  for (const module of modules) module.register(router);
  return router;
}

module.exports = { register, modules };
