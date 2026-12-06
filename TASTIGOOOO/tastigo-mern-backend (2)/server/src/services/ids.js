const crypto = require('crypto');

const newOrderNo = () =>
  `TG-${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

module.exports = { newOrderNo };
