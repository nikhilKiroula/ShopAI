import { Product } from "../models/product.model.js";
import { finalPriceExpression } from "./pricing-math.js";

// Products created before discounts existed have no finalPrice yet.
// Runs on startup; a cheap no-op once everything is filled in.
const backfillFinalPrices = async () => {
    const result = await Product.updateMany(
        { finalPrice: { $in: [null, undefined] } },
        [
            {
                $set: {
                    discountPercent: { $ifNull: ["$discountPercent", 0] },
                    finalPrice: finalPriceExpression(),
                },
            },
        ],
        { updatePipeline: true }
    );

    return result.modifiedCount;
};

export { backfillFinalPrices };
