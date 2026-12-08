import mongoose, { Schema } from "mongoose";

import { computeFinalPrice } from "../utils/pricing-math.js";

const productSchema = new Schema(
    {

        name: {
            type: String,
            required: true,
            trim: true,
        },

        description: {
            type: String,
            required: true,
            trim: true,
        },

        price: {
            type: Number,
            required: true,
            min: 0,
        },

        // Discount (in %) set by the admin. "price" stays the original price
        // (MRP); customers pay "finalPrice".
        discountPercent: {
            type: Number,
            default: 0,
            min: 0,
            max: 90,
        },

        // Price after discount. Kept in the database (not computed on read)
        // so the store can sort and filter by what customers actually pay.
        finalPrice: {
            type: Number,
            min: 0,
        },

        category: {
            type: String,
            required: true,
            trim: true,
        },

        brand: {
            type: String,
            trim: true,
        },

        images: [
            {
                url: {
                    type: String,
                    required: true,
                },

                publicId:{
                    type: String,
                    required: true,
                }
            },
        ],

        stock: {
            type: Number,
            required: true,
            min: 0,
            default: 0,
        },

        ratings: {
            average: {
                type: Number,
                max: 5,
                min: 0,
                default: 0,
            },

            count:{
                type:Number,
                default:0,
                min:0,
            }
        },

        isActive: {
            type: Boolean,
            default: true,
        },

        createdBy: {
            type: mongoose.Types.ObjectId,
            ref: "User",
            required: true
        },
    },
    { timestamps: true });

// Keeps finalPrice in sync every time a product is created or saved
productSchema.pre("validate", function () {
    this.finalPrice = computeFinalPrice(this.price, this.discountPercent);
});

const Product = mongoose.model("Product", productSchema);

export { Product }