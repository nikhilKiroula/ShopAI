import fs from "fs";

import { Product } from "../models/product.model.js";
import { Order } from "../models/order.model.js";
import { Cart } from "../models/cart.model.js";
import { Wishlist } from "../models/wishlist.model.js";
import { asyncHandler } from "../utils/asyncHandler.js"
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import {
    uploadOnCloudinary,
    deleteFromCloudinary,
} from "../utils/cloudinary.js";
import { buildPagination, parsePagination } from "../utils/pagination.js";
import {
    MAX_DISCOUNT_PERCENT,
    finalPriceExpression,
} from "../utils/pricing-math.js";
import {
    escapeRegex,
    parseNumber,
    requireString,
} from "../utils/validators.js";

const PRODUCT_SORTS = {
    // Sort by what customers actually pay (after discount)
    price_asc: { finalPrice: 1, _id: 1 },
    price_desc: { finalPrice: -1, _id: 1 },
    rating: { "ratings.average": -1, _id: 1 },
    newest: { createdAt: -1, _id: 1 },
};

const parseDiscount = (value) => {
    const discount = parseNumber(value, "Discount", { integer: true });

    if (discount > MAX_DISCOUNT_PERCENT) {
        throw new ApiError(
            400,
            `Discount cannot be more than ${MAX_DISCOUNT_PERCENT}%`
        );
    }

    return discount;
};

// Multer writes uploads to disk first. Remove them when a request fails
// before they reach Cloudinary, so temp files do not pile up.
const removeLocalFiles = (files = []) => {
    for (const file of files) {
        try {
            if (file?.path && fs.existsSync(file.path)) {
                fs.unlinkSync(file.path);
            }
        } catch (error) {
            console.error("Could not remove temp file:", error.message);
        }
    }
};

// Uploads every file; if one fails, the ones already uploaded are deleted
// again so no orphaned images are left on Cloudinary.
const uploadProductImages = async (files) => {
    const uploadedImages = [];

    try {
        for (const file of files) {
            const uploadedImage = await uploadOnCloudinary(
                file.path,
                "shopai/products"
            );

            if (!uploadedImage) {
                throw new ApiError(500, "Failed to upload product image");
            }

            uploadedImages.push({
                url: uploadedImage.secure_url,
                publicId: uploadedImage.public_id,
            });
        }
    } catch (error) {
        for (const image of uploadedImages) {
            await deleteFromCloudinary(image.publicId);
        }

        removeLocalFiles(files);

        throw error;
    }

    return uploadedImages;
};

const createProduct = asyncHandler(async (req, res) => {
    let fields;

    try {
        const { name, description, price, category, brand, stock } = req.body;

        fields = {
            name: requireString(name, "Name"),
            description: requireString(description, "Description"),
            category: requireString(category, "Category"),
            brand: typeof brand === "string" ? brand.trim() : undefined,
            price: parseNumber(price, "Price"),
            stock: parseNumber(stock, "Stock", { integer: true }),
            discountPercent: parseDiscount(req.body.discountPercent ?? 0),
        };

        if (!req.files || req.files.length === 0) {
            throw new ApiError(400, "At least one product image is required");
        }
    } catch (error) {
        removeLocalFiles(req.files);
        throw error;
    }

    const images = await uploadProductImages(req.files);

    let product;

    try {
        product = await Product.create({
            ...fields,
            images,
            createdBy: req.user._id,
        });
    } catch (error) {
        for (const image of images) {
            await deleteFromCloudinary(image.publicId);
        }

        throw error;
    }

    return res
        .status(201)
        .json(new ApiResponse(
            201,
            product,
            "Product created successfully"
        ))
});

const getAllProducts = asyncHandler(async (req, res) => {
    const { category, search, sort } = req.query;
    const pagination = parsePagination(req.query);

    const filter = {
        isActive: true,
    };

    // Query values must be plain strings (blocks operator objects like ?category[$ne]=x)
    if (typeof category === "string" && category) {
        filter.category = category;
    }

    if (typeof search === "string" && search.trim()) {
        const pattern = escapeRegex(search.trim());

        filter.$or = [
            { name: { $regex: pattern, $options: "i" } },
            { description: { $regex: pattern, $options: "i" } },
        ];
    }

    const sortBy = PRODUCT_SORTS[sort] || PRODUCT_SORTS.newest;

    const [products, total] = await Promise.all([
        Product.find(filter)
            .sort(sortBy)
            .skip(pagination.skip)
            .limit(pagination.limit),
        Product.countDocuments(filter),
    ]);

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                products,
                "Products fetched successfully",
                buildPagination(pagination, total)
            )
        );
});


const getAdminProducts = asyncHandler(async (req, res) => {
    const { search } = req.query;
    const pagination = parsePagination(req.query, 20);

    const filter = {};

    if (typeof search === "string" && search.trim()) {
        const pattern = escapeRegex(search.trim());

        filter.$or = [
            { name: { $regex: pattern, $options: "i" } },
            { category: { $regex: pattern, $options: "i" } },
        ];
    }

    const [products, total] = await Promise.all([
        Product.find(filter)
            .sort({ createdAt: -1, _id: 1 })
            .skip(pagination.skip)
            .limit(pagination.limit),
        Product.countDocuments(filter),
    ]);

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                products,
                "Admin products fetched successfully",
                buildPagination(pagination, total)
            )
        );
});


const getProductById = asyncHandler(async (req, res) => {

    const { productId } = req.params;

    const product = await Product.findOne({
        _id: productId,
        isActive: true,
    });

    if (!product) throw new ApiError(404, "Product not found");

    return res
        .status(200)
        .json(new ApiResponse(
            200,
            product,
            "Product fetched successfully"
        ))
});


const getAdminProductById = asyncHandler(async (req, res) => {
    const { productId } = req.params;

    const product = await Product.findById(productId);

    if (!product) {
        throw new ApiError(404, "Product not found");
    }

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                product,
                "Admin product fetched successfully"
            )
        );
});


const getCategories = asyncHandler(async (req, res) => {
    const categories = await Product.distinct("category", {
        isActive: true,
    });

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                categories,
                "Categories fetched successfully"
            )
        );
});

const updateProduct = asyncHandler(async (req, res) => {
    const { productId } = req.params;

    const product = await Product.findById(productId);

    if (!product) {
        removeLocalFiles(req.files);
        throw new ApiError(404, "Product not found");
    }

    const {
        name,
        description,
        price,
        category,
        brand,
        stock,
        isActive,
    } = req.body;

    try {
        if (name !== undefined) product.name = requireString(name, "Name");
        if (description !== undefined) {
            product.description = requireString(description, "Description");
        }
        if (category !== undefined) {
            product.category = requireString(category, "Category");
        }
        if (brand !== undefined) {
            product.brand = typeof brand === "string" ? brand.trim() : brand;
        }
        if (price !== undefined) product.price = parseNumber(price, "Price");
        if (stock !== undefined) {
            product.stock = parseNumber(stock, "Stock", { integer: true });
        }
        if (req.body.discountPercent !== undefined) {
            product.discountPercent = parseDiscount(req.body.discountPercent);
        }
        if (isActive !== undefined) {
            product.isActive = isActive === true || isActive === "true";
        }
    } catch (error) {
        removeLocalFiles(req.files);
        throw error;
    }

    // Replace images only when new ones are provided
    let oldImages = [];

    if (req.files && req.files.length > 0) {
        // Upload the new images first; old ones are deleted only afterwards,
        // so a failed upload never leaves the product without images.
        const uploadedImages = await uploadProductImages(req.files);

        oldImages = product.images;
        product.images = uploadedImages;
    }

    let updatedProduct;

    try {
        updatedProduct = await product.save();
    } catch (error) {
        if (oldImages.length > 0) {
            for (const image of product.images) {
                await deleteFromCloudinary(image.publicId);
            }
        }

        throw error;
    }

    for (const image of oldImages) {
        await deleteFromCloudinary(image.publicId);
    }

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                updatedProduct,
                "Product updated successfully"
            )
        );
});

// Set the discount of a single product
const setProductDiscount = asyncHandler(async (req, res) => {
    const { productId } = req.params;
    const discountPercent = parseDiscount(req.body.discountPercent);

    // Pipeline update: discount and the final price change together, atomically
    const product = await Product.findOneAndUpdate(
        { _id: productId },
        [
            {
                $set: {
                    discountPercent,
                    finalPrice: finalPriceExpression(discountPercent),
                },
            },
        ],
        { returnDocument: "after", updatePipeline: true }
    );

    if (!product) {
        throw new ApiError(404, "Product not found");
    }

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                product,
                discountPercent > 0
                    ? `${discountPercent}% discount applied`
                    : "Discount removed"
            )
        );
});

// Set the same discount on all products, a whole category, or chosen products
const setBulkDiscount = asyncHandler(async (req, res) => {
    const { scope, category, productIds } = req.body;
    const discountPercent = parseDiscount(req.body.discountPercent);

    const filter = {};

    if (scope === "category") {
        filter.category = requireString(category, "Category");
    } else if (scope === "products") {
        if (!Array.isArray(productIds) || productIds.length === 0) {
            throw new ApiError(400, "Select at least one product");
        }

        filter._id = { $in: productIds };
    } else if (scope !== "all") {
        throw new ApiError(400, "Scope must be all, category or products");
    }

    const result = await Product.updateMany(
        filter,
        [
            {
                $set: {
                    discountPercent,
                    finalPrice: finalPriceExpression(discountPercent),
                },
            },
        ],
        { updatePipeline: true }
    );

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                { matched: result.matchedCount, modified: result.modifiedCount },
                `Discount of ${discountPercent}% applied to ${result.matchedCount} product(s)`
            )
        );
});

const deleteProduct = asyncHandler(async (req, res) => {
    const { productId } = req.params;

    const product = await Product.findById(productId);

    if (!product) {
        throw new ApiError(404, "Product not found");
    }

    // Nobody should keep a product that is going away in their cart / wishlist
    await Promise.all([
        Cart.updateMany(
            { "items.product": product._id },
            { $pull: { items: { product: product._id } } }
        ),
        Wishlist.updateMany(
            { products: product._id },
            { $pull: { products: product._id } }
        ),
    ]);

    // Products that appear in past orders are kept (hidden from the store),
    // so order history, invoices and refunds keep working.
    const hasOrders = await Order.exists({ "items.product": product._id });

    if (hasOrders) {
        product.isActive = false;

        await product.save();

        return res
            .status(200)
            .json(
                new ApiResponse(
                    200,
                    product,
                    "Product has order history, so it was deactivated instead of deleted"
                )
            );
    }

    for (const image of product.images) {
        await deleteFromCloudinary(image.publicId);
    }

    await Product.findByIdAndDelete(productId);

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                null,
                "Product deleted successfully"
            )
        );
});


export {
    createProduct,
    getAllProducts,
    getAdminProducts,
    getProductById,
    getAdminProductById,
    updateProduct,
    setProductDiscount,
    setBulkDiscount,
    deleteProduct,
    getCategories,
}
