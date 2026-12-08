import test from "node:test";
import assert from "node:assert/strict";

import {
    escapeRegex,
    normalizeEmail,
    parseNumber,
    validatePassword,
} from "../src/utils/validators.js";
import { buildPagination, parsePagination } from "../src/utils/pagination.js";
import errorMiddleware from "../src/middlewares/error.middleware.js";

const runErrorMiddleware = (err) => {
    let result;

    const res = {
        status(code) {
            result = { code };
            return this;
        },
        json(body) {
            result.body = body;
            return this;
        },
    };

    const originalError = console.error;
    console.error = () => {};
    errorMiddleware(err, { method: "GET", originalUrl: "/x" }, res, () => {});
    console.error = originalError;

    return result;
};

test("escapeRegex neutralises regex metacharacters", () => {
    assert.equal(escapeRegex("a.b(c)*[d]"), "a\\.b\\(c\\)\\*\\[d\\]");
    assert.doesNotThrow(() => new RegExp(escapeRegex("(((")));
});

test("normalizeEmail trims, lower-cases and rejects non-strings", () => {
    assert.equal(normalizeEmail("  Foo@Bar.COM "), "foo@bar.com");
    assert.throws(() => normalizeEmail({ $gt: "" }), { statusCode: 400 });
    assert.throws(() => normalizeEmail("not-an-email"), { statusCode: 400 });
});

test("validatePassword enforces length limits", () => {
    assert.equal(validatePassword("longenough1"), "longenough1");
    assert.throws(() => validatePassword("short"), { statusCode: 400 });
    assert.throws(() => validatePassword("x".repeat(73)), { statusCode: 400 });
    assert.throws(() => validatePassword(123456789), { statusCode: 400 });
});

test("parseNumber accepts numeric strings and rejects bad values", () => {
    assert.equal(parseNumber("12.5", "Price"), 12.5);
    assert.equal(parseNumber("3", "Stock", { integer: true }), 3);
    assert.throws(() => parseNumber("-1", "Price"), { statusCode: 400 });
    assert.throws(() => parseNumber("abc", "Price"), { statusCode: 400 });
    assert.throws(() => parseNumber("1.5", "Stock", { integer: true }), {
        statusCode: 400,
    });
    assert.throws(() => parseNumber("", "Price"), { statusCode: 400 });
});

test("pagination clamps page and limit", () => {
    assert.deepEqual(parsePagination({}), { page: 1, limit: 12, skip: 0 });
    assert.deepEqual(parsePagination({ page: "3", limit: "10" }), {
        page: 3,
        limit: 10,
        skip: 20,
    });
    assert.equal(parsePagination({ limit: "100000" }).limit, 100);
    assert.equal(parsePagination({ page: "-4" }).page, 1);
    assert.deepEqual(buildPagination({ page: 2, limit: 10 }, 25), {
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
    });
});

test("error middleware maps library errors to 4xx and hides internals", () => {
    assert.equal(runErrorMiddleware({ name: "CastError", path: "_id" }).code, 400);
    assert.equal(runErrorMiddleware({ code: 11000, keyPattern: { email: 1 } }).code, 409);
    assert.equal(runErrorMiddleware({ name: "TokenExpiredError" }).code, 401);

    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const unexpected = runErrorMiddleware(new Error("db password is hunter2"));
    process.env.NODE_ENV = previous;

    assert.equal(unexpected.code, 500);
    assert.equal(unexpected.body.message, "Something went wrong");
});
