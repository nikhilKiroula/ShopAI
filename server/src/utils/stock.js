import { Product } from "../models/product.model.js";
import { ApiError } from "./ApiError.js";

// Atomically takes stock for every item. Each decrement only succeeds while
// enough stock is left, so two concurrent orders can never oversell.
// If any item fails, everything reserved so far is put back.
const reserveStock = async (items) => {
    const reserved = [];

    try {
        for (const item of items) {
            const result = await Product.updateOne(
                {
                    _id: item.product,
                    isActive: true,
                    stock: { $gte: item.quantity },
                },
                { $inc: { stock: -item.quantity } }
            );

            if (result.modifiedCount !== 1) {
                throw new ApiError(
                    400,
                    `Insufficient stock for ${item.name}`
                );
            }

            reserved.push(item);
        }
    } catch (error) {
        await restoreStock(reserved);
        throw error;
    }
};

const restoreStock = async (items) => {
    for (const item of items) {
        await Product.updateOne(
            { _id: item.product },
            { $inc: { stock: item.quantity } }
        );
    }
};

export { reserveStock, restoreStock };
