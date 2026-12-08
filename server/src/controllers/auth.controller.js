import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import crypto from "crypto";

import { sendEmail } from "../utils/sendEmail.js";
import { User } from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
    accessCookieOptions,
    baseCookieOptions,
    refreshCookieOptions,
} from "../utils/cookieOptions.js";
import {
    normalizeEmail,
    requireString,
    validatePassword,
} from "../utils/validators.js";

import { generateAccessAndRefreshToken } from "../utils/generateTokens.js";

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

const registerUser = asyncHandler(async (req, res) => {
    const name = requireString(req.body.name, "Name");
    const email = normalizeEmail(req.body.email);
    const password = validatePassword(req.body.password);

    if (name.length < 2 || name.length > 60) {
        throw new ApiError(400, "Name must be between 2 and 60 characters");
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
        throw new ApiError(409, "User already exists");
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
        name,
        email,
        password: hashedPassword,
    });

    const createdUser = await User.findById(user._id).select(
        "-password -refreshToken"
    );

    return res.status(201).json(
        new ApiResponse(
            201,
            createdUser,
            "User registered successfully"
        )
    );
});


const loginUser = asyncHandler(async (req, res) => {
    const { password } = req.body;

    if (!req.body.email || typeof password !== "string" || !password) {
        throw new ApiError(400, "Email and password are required");
    }

    const email = normalizeEmail(req.body.email);

    const user = await User.findOne({ email });

    if (!user) {
        throw new ApiError(401, "Invalid email or password");
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
        throw new ApiError(401, "Invalid email or password");
    }

    if (!user.isActive) {
        throw new ApiError(
            403,
            "Your account has been deactivated. Please contact support."
        );
    }

    // Generates both tokens and stores the refresh token (single save)
    const { accessToken, refreshToken } =
        await generateAccessAndRefreshToken(user._id);

    const loggedInUser = await User.findById(user._id).select(
        "-password -refreshToken"
    );

    // Tokens are only sent as httpOnly cookies so JavaScript can never read them
    return res
        .status(200)
        .cookie("accessToken", accessToken, accessCookieOptions)
        .cookie("refreshToken", refreshToken, refreshCookieOptions)
        .json(
            new ApiResponse(
                200,
                { user: loggedInUser },
                "User logged in successfully"
            )
        );
});


const refreshAccessToken = asyncHandler(async (req, res) => {
    const incomingRefreshToken =
        req.cookies?.refreshToken || req.body?.refreshToken;

    if (!incomingRefreshToken || typeof incomingRefreshToken !== "string") {
        throw new ApiError(401, "Unauthorized request");
    }

    let decodedToken;

    try {
        decodedToken = jwt.verify(
            incomingRefreshToken,
            process.env.REFRESH_TOKEN_SECRET
        );
    } catch {
        throw new ApiError(401, "Invalid or expired refresh token");
    }

    const user = await User.findById(decodedToken?.userId);

    if (!user) {
        throw new ApiError(401, "Invalid refresh token");
    }

    if (incomingRefreshToken !== user.refreshToken) {
        throw new ApiError(401, "Refresh token is expired or used");
    }

    if (!user.isActive) {
        throw new ApiError(401, "Your account has been deactivated");
    }

    const { accessToken, refreshToken: newRefreshToken } =
        await generateAccessAndRefreshToken(user._id);

    return res
        .status(200)
        .cookie("accessToken", accessToken, accessCookieOptions)
        .cookie("refreshToken", newRefreshToken, refreshCookieOptions)
        .json(
            new ApiResponse(
                200,
                null,
                "Access token refreshed successfully"
            )
        );
});


const logoutUser = asyncHandler(async (req, res) => {
    await User.findByIdAndUpdate(req.user._id, {
        $unset: { refreshToken: 1 },
    });

    return res
        .status(200)
        .clearCookie("accessToken", baseCookieOptions)
        .clearCookie("refreshToken", baseCookieOptions)
        .json(
            new ApiResponse(200, null, "User logged out successfully")
        );
});


const getProfile = asyncHandler(async (req, res) => {
    return res.status(200).json(
        new ApiResponse(
            200,
            req.user,
            "User profile fetched successfully"
        )
    );
});


const forgotPassword = asyncHandler(async (req, res) => {
    const email = normalizeEmail(req.body.email);

    // Same response whether or not the account exists
    const genericResponse = new ApiResponse(
        200,
        null,
        "If an account exists with this email, a reset link has been sent"
    );

    const user = await User.findOne({ email });

    if (!user || !user.isActive) {
        return res.status(200).json(genericResponse);
    }

    const resetToken = crypto.randomBytes(32).toString("hex");

    // Only the hash is stored in the database
    user.resetPasswordToken = crypto
        .createHash("sha256")
        .update(resetToken)
        .digest("hex");

    user.resetPasswordExpires = Date.now() + RESET_TOKEN_TTL_MS;

    await user.save({ validateBeforeSave: false });

    const resetUrl = `${process.env.CLIENT_URL}/reset-password/${resetToken}`;

    try {
        await sendEmail({
            to: user.email,
            subject: "Reset your ShopAI password",
            html: `
            <div style="font-family: Arial, sans-serif; line-height: 1.6;">
                <h2>Reset Your ShopAI Password</h2>

                <p>We received a request to reset your password.</p>

                <p>Click the button below to create a new password.</p>

                <a
                    href="${resetUrl}"
                    style="
                        display:inline-block;
                        padding:12px 20px;
                        background:#0B57D0;
                        color:white;
                        text-decoration:none;
                        border-radius:6px;
                    "
                >
                    Reset Password
                </a>

                <p style="color:#666;">This link will expire in 15 minutes.</p>

                <p style="color:#666;">
                    If you did not request this, you can safely ignore this email.
                </p>
            </div>
        `,
        });
    } catch (error) {
        // Invalidate the unusable token and log the failure, but do not tell
        // the caller anything that would reveal whether the account exists.
        user.resetPasswordToken = null;
        user.resetPasswordExpires = null;
        await user.save({ validateBeforeSave: false });

        console.error("Password reset email failed:", error.message);
    }

    return res.status(200).json(genericResponse);
});

const resetPassword = asyncHandler(async (req, res) => {
    const { token } = req.params;
    const password = validatePassword(req.body.password);

    const hashedToken = crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");

    const user = await User.findOne({
        resetPasswordToken: hashedToken,
        resetPasswordExpires: { $gt: Date.now() },
    });

    if (!user) {
        throw new ApiError(400, "Reset token is invalid or expired");
    }

    user.password = await bcrypt.hash(password, 10);

    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;

    // Log the user out of every existing session
    user.refreshToken = null;

    await user.save();

    return res.status(200).json(
        new ApiResponse(200, null, "Password reset successfully")
    );
});

export {
    registerUser,
    loginUser,
    refreshAccessToken,
    logoutUser,
    getProfile,
    forgotPassword,
    resetPassword,
};
