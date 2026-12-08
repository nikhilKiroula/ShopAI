const MAX_DISCOUNT_PERCENT = 90;

// Selling price after the admin's discount, in whole rupees
const computeFinalPrice = (price, discountPercent = 0) =>
    Math.round(price * (1 - (discountPercent || 0) / 100));

// Same formula as an aggregation-pipeline expression, so bulk updates can
// recompute finalPrice inside MongoDB. `discount` is a field path or a number.
const finalPriceExpression = (discount = "$discountPercent") => ({
    $round: [
        {
            $multiply: [
                "$price",
                {
                    $subtract: [
                        1,
                        { $divide: [{ $ifNull: [discount, 0] }, 100] },
                    ],
                },
            ],
        },
        0,
    ],
});

export { MAX_DISCOUNT_PERCENT, computeFinalPrice, finalPriceExpression };
