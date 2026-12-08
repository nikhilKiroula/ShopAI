import { Review } from "../models/review.model.js";
import { Product } from "../models/product.model.js";
import { Order } from "../models/order.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parseNumber, requireString } from "../utils/validators.js";

const MAX_COMMENT_LENGTH = 1000;

// Recomputes a product's average rating and review count from its reviews.
// Uses updateOne, so no other product field is validated or overwritten.
const recalculateProductRating = async (productId) => {
    const [stats] = await Review.aggregate([
        { $match: { product: productId } },
        {
            $group: {
                _id: "$product",
                average: { $avg: "$ratings" },
                count: { $sum: 1 },
            },
        },
    ]);

    await Product.updateOne(
        { _id: productId },
        {
            $set: {
                "ratings.average": stats
                    ? Number(stats.average.toFixed(1))
                    : 0,
                "ratings.count": stats ? stats.count : 0,
            },
        }
    );
};

const parseReviewInput = (body) => {
    const ratings = parseNumber(body.ratings, "Rating", {
        min: 1,
        integer: true,
    });

    if (ratings > 5) {
        throw new ApiError(400, "Rating must be between 1 and 5");
    }

    const comment = requireString(body.comment, "Comment");

    if (comment.length > MAX_COMMENT_LENGTH) {
        throw new ApiError(
            400,
            `Comment must be at most ${MAX_COMMENT_LENGTH} characters`
        );
    }

    return { ratings, comment };
};


// Create Review
const createReview = asyncHandler(async (req, res) => {
    const { productId } = req.params;
    const { ratings, comment } = parseReviewInput(req.body);

    const product = await Product.findById(productId);

    if (!product) {
        throw new ApiError(404, "Product not found");
    }

    // Only customers who actually received the product can review it
    const hasPurchased = await Order.exists({
        user: req.user._id,
        orderStatus: "Delivered",
        "items.product": product._id,
    });

    if (!hasPurchased) {
        throw new ApiError(
            403,
            "You can review a product only after it has been delivered to you"
        );
    }

    const existingReview = await Review.findOne({
        product: productId,
        user: req.user._id,
    });

    if (existingReview) {
        throw new ApiError(
            400,
            "You have already reviewed this product"
        );
    }

    const review = await Review.create({
        product: productId,
        user: req.user._id,
        ratings,
        comment,
    });

    await recalculateProductRating(product._id);

    return res
        .status(201)
        .json(
            new ApiResponse(
                201,
                review,
                "Review created successfully"
            )
        );
});


// Get Reviews of a Product
const getProductReviews = asyncHandler(async (req, res) => {
    const { productId } = req.params;

    const product = await Product.findById(productId);

    if (!product) {
        throw new ApiError(404, "Product not found");
    }

    const reviews = await Review.find({
        product: productId,
    })
        .populate("user", "name")
        .sort({ createdAt: -1 });

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                reviews,
                "Reviews fetched successfully"
            )
        );
});


// Update Review
const updateReview = asyncHandler(async (req, res) => {
    const { reviewId } = req.params;
    const { ratings, comment } = parseReviewInput(req.body);

    const review = await Review.findById(reviewId);

    if (!review) {
        throw new ApiError(404, "Review not found");
    }

    if (review.user.toString() !== req.user._id.toString()) {
        throw new ApiError(
            403,
            "You can only update your own review"
        );
    }

    review.ratings = ratings;
    review.comment = comment;

    await review.save();

    await recalculateProductRating(review.product);

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                review,
                "Review updated successfully"
            )
        );
});


// Delete Review (the author, or an admin moderating)
const deleteReview = asyncHandler(async (req, res) => {
    const { reviewId } = req.params;

    const review = await Review.findById(reviewId);

    if (!review) {
        throw new ApiError(404, "Review not found");
    }

    const isOwner = review.user.toString() === req.user._id.toString();

    if (!isOwner && req.user.role !== "admin") {
        throw new ApiError(
            403,
            "You can only delete your own review"
        );
    }

    await Review.findByIdAndDelete(reviewId);

    await recalculateProductRating(review.product);

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                null,
                "Review deleted successfully"
            )
        );
});


export {
    createReview,
    getProductReviews,
    updateReview,
    deleteReview,
};
