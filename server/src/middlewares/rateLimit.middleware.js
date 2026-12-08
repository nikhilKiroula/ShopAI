import rateLimit from "express-rate-limit";

const buildLimiter = ({ windowMs, limit, message, ...options }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        message,
        errors: [],
      });
    },
    ...options,
  });

// Generic protection for the whole API
export const apiLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  message: "Too many requests. Please try again later.",
});

// Login / register: slows down password guessing and fake sign-ups.
// Successful logins are not counted, so normal users are never blocked.
export const authLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: "Too many attempts. Please try again in 15 minutes.",
});

// Forgot / reset password: prevents email spam and token guessing
export const passwordResetLimiter = buildLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: "Too many password reset requests. Please try again in an hour.",
});
