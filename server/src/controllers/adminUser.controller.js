import { User } from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildPagination, parsePagination } from "../utils/pagination.js";
import { escapeRegex } from "../utils/validators.js";

// =====================================================
// Get All Users
// =====================================================

const getAllUsers = asyncHandler(async (req, res) => {
    const { search } = req.query;
    const pagination = parsePagination(req.query, 20);

    const filter = {};

    // Search by name or email (input is escaped so it cannot be abused as a regex)
    if (typeof search === "string" && search.trim()) {
        const pattern = escapeRegex(search.trim());

        filter.$or = [
            { name: { $regex: pattern, $options: "i" } },
            { email: { $regex: pattern, $options: "i" } },
        ];
    }

    const [users, total] = await Promise.all([
        User.find(filter)
            .select("-password -refreshToken -resetPasswordToken -resetPasswordExpires")
            .sort({ createdAt: -1 })
            .skip(pagination.skip)
            .limit(pagination.limit),
        User.countDocuments(filter),
    ]);

    return res.status(200).json(
        new ApiResponse(
            200,
            users,
            "Users fetched successfully",
            buildPagination(pagination, total)
        )
    );
});

// =====================================================
// Get Single User
// =====================================================

const getUserById = asyncHandler(async (req, res) => {
    const { userId } = req.params;

    const user = await User.findById(userId)
        .select("-password -refreshToken");

    if (!user) {
        throw new ApiError(404, "User not found");
    }

    return res.status(200).json(
        new ApiResponse(
            200,
            user,
            "User fetched successfully"
        )
    );
});

// =====================================================
// Update User Role
// =====================================================

const updateUserRole = asyncHandler(async (req, res) => {
    const { userId } = req.params;
    const { role } = req.body;

    if (!["user", "admin"].includes(role)) {
        throw new ApiError(
            400,
            "Invalid role"
        );
    }

    // Admin should not be able to change their own role
    if (req.user._id.toString() === userId) {
        throw new ApiError(
            400,
            "You cannot change your own role"
        );
    }

    const user = await User.findById(userId);

    if (!user) {
        throw new ApiError(404, "User not found");
    }

    user.role = role;

    await user.save();

    const updatedUser = await User.findById(userId)
        .select("-password -refreshToken");

    return res.status(200).json(
        new ApiResponse(
            200,
            updatedUser,
            "User role updated successfully"
        )
    );
});

// =====================================================
// Toggle User Active Status
// =====================================================

const toggleUserStatus = asyncHandler(async (req, res) => {
    const { userId } = req.params;

    // Admin should not be able to deactivate themselves
    if (req.user._id.toString() === userId) {
        throw new ApiError(
            400,
            "You cannot change your own account status"
        );
    }

    const user = await User.findById(userId);

    if (!user) {
        throw new ApiError(404, "User not found");
    }

    user.isActive = !user.isActive;

    // Deactivating also ends the user's session so the ban applies immediately
    if (!user.isActive) {
        user.refreshToken = null;
    }

    await user.save();

    const updatedUser = await User.findById(userId)
        .select("-password -refreshToken");

    return res.status(200).json(
        new ApiResponse(
            200,
            updatedUser,
            `User ${
                user.isActive
                    ? "activated"
                    : "deactivated"
            } successfully`
        )
    );
});

export {
    getAllUsers,
    getUserById,
    updateUserRole,
    toggleUserStatus,
};