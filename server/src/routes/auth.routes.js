import express from "express";
import { verifyJWT } from "../middlewares/auth.middleware.js";
import {
    authLimiter,
    passwordResetLimiter,
} from "../middlewares/rateLimit.middleware.js";

import {
    registerUser,
    loginUser,
    refreshAccessToken,
    logoutUser,
    getProfile,
    forgotPassword,
    resetPassword,
} from "../controllers/auth.controller.js";

const router = express.Router();

router.post("/register", authLimiter, registerUser);
router.post("/login", authLimiter, loginUser);

router.post("/forgot-password", passwordResetLimiter, forgotPassword);
router.post("/reset-password/:token", passwordResetLimiter, resetPassword);

router.post("/refresh-token", refreshAccessToken);

router.post("/logout", verifyJWT, logoutUser);
router.get("/profile", verifyJWT, getProfile);

export default router;
