// validate(schema, 'body' | 'query' | 'params') -> replaces req[part] with the parsed value
const validate = (schema, part = 'body') => (req, _res, next) => {
  try {
    req[part] = schema.parse(req[part]);
    next();
  } catch (err) {
    next(err);
  }
};

module.exports = { validate };
