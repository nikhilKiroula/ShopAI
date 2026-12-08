import { ApiError } from "./ApiError.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72; // bcrypt ignores everything after 72 bytes

// Request bodies can contain objects (e.g. { "$gt": "" }), which would turn
// a plain `findOne({ email })` into a NoSQL injection. Only accept strings.
const requireString = (value, fieldName) => {
    if (typeof value !== "string" || value.trim() === "") {
        throw new ApiError(400, `${fieldName} is required`);
    }

    return value.trim();
};

const normalizeEmail = (value) => {
    const email = requireString(value, "Email").toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
        throw new ApiError(400, "Invalid email address");
    }

    return email;
};

const validatePassword = (value) => {
    if (typeof value !== "string" || value.length === 0) {
        throw new ApiError(400, "Password is required");
    }

    if (value.length < MIN_PASSWORD_LENGTH) {
        throw new ApiError(
            400,
            `Password must be at least ${MIN_PASSWORD_LENGTH} characters`
        );
    }

    if (value.length > MAX_PASSWORD_LENGTH) {
        throw new ApiError(
            400,
            `Password must be at most ${MAX_PASSWORD_LENGTH} characters`
        );
    }

    return value;
};

// Parses numeric input that may arrive as a string (multipart/form-data).
const parseNumber = (value, fieldName, { min = 0, integer = false } = {}) => {
    const parsed =
        typeof value === "number" ? value : Number(String(value).trim());

    if (
        value === "" ||
        value === null ||
        !Number.isFinite(parsed) ||
        parsed < min ||
        (integer && !Number.isInteger(parsed))
    ) {
        throw new ApiError(
            400,
            `${fieldName} must be ${integer ? "a whole number" : "a number"} greater than or equal to ${min}`
        );
    }

    return parsed;
};

// Escapes user input so it can be safely embedded in a RegExp.
const escapeRegex = (value) =>
    String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export {
    EMAIL_REGEX,
    requireString,
    normalizeEmail,
    validatePassword,
    parseNumber,
    escapeRegex,
};
