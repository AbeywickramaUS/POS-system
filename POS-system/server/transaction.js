const mongoose = require('mongoose');

// Mongoose propagates this transaction's session to sequential model operations.
module.exports = work => mongoose.connection.transaction(work, {
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority', j: true }
});
