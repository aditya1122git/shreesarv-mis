export function apiNotFound(req, res) {
  res.status(404).json({
    message: 'API endpoint not found.'
  });
}
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.code === 11000) return res.status(409).json({
    message: 'This email, employee ID or payroll month already exists.'
  });
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : ['ValidationError', 'StrictModeError', 'CastError'].includes(err.name) ? 400 : 500);
  if (status >= 500) console.error('[MIS]', err.name, err.message?.replace(/mongodb[^\s]+/g, '[database URI hidden]'));
  const message = status >= 500 ? 'Something went wrong. Please try again.' : err.code === 'LIMIT_FILE_SIZE' ? 'File exceeds the 50 MB limit.' : err.message;
  res.status(status).json({
    message
  });
}
