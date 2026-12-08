// Turns known library errors (Mongoose, JWT, Multer) into proper 4xx
// responses instead of a generic 500.
const normalizeError = (err) => {
  if (err.statusCode) {
    return { statusCode: err.statusCode, message: err.message, errors: err.errors };
  }

  if (err.name === "ValidationError" && err.errors) {
    const errors = Object.values(err.errors).map((e) => e.message);

    return { statusCode: 400, message: errors[0] || "Validation failed", errors };
  }

  if (err.name === "CastError") {
    return { statusCode: 400, message: `Invalid ${err.path}` };
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || "value";

    return { statusCode: 409, message: `${field} already exists` };
  }

  if (err.name === "TokenExpiredError") {
    return { statusCode: 401, message: "Token has expired" };
  }

  if (err.name === "JsonWebTokenError" || err.name === "NotBeforeError") {
    return { statusCode: 401, message: "Invalid token" };
  }

  if (err.name === "MulterError") {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Image is too large (max 5 MB)"
        : err.message;

    return { statusCode: 400, message };
  }

  if (err.type === "entity.parse.failed") {
    return { statusCode: 400, message: "Invalid JSON body" };
  }

  return null;
};

const errorMiddleware = (err, req, res, next) => {
  const known = normalizeError(err);

  const statusCode = known?.statusCode || 500;

  if (statusCode >= 500) {
    console.error(`${req.method} ${req.originalUrl}:`, err);
  }

  // Never leak internal error messages for unexpected failures
  const message =
    known?.message ||
    (process.env.NODE_ENV === "production"
      ? "Something went wrong"
      : err.message || "Something went wrong");

  return res.status(statusCode).json({
    success: false,
    message,
    errors: known?.errors || [],
  });
};

export default errorMiddleware;
