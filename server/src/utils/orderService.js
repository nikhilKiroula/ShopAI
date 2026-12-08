import razorpay from "../config/razorpay.js";
import { Order } from "../models/order.model.js";
import { Payment } from "../models/payment.model.js";
import { ApiError } from "./ApiError.js";
import { restoreStock } from "./stock.js";

const CANCELLABLE_STATUSES = ["Pending", "Confirmed", "Processing"];

const UNPAID_ORDER_EXPIRY_MINUTES =
    Number(process.env.UNPAID_ORDER_EXPIRY_MINUTES) || 30;

// Moves an order to "Cancelled" and puts its stock back. The status change is
// a single conditional update, so the stock can only be restored once even if
// the customer, an admin and the expiry job all try to cancel at the same time.
// Returns the updated order, or null if it was no longer cancellable.
const cancelOrderAtomically = async (filter, extraUpdate = {}) => {
    const order = await Order.findOneAndUpdate(
        { ...filter, orderStatus: { $in: CANCELLABLE_STATUSES } },
        { $set: { orderStatus: "Cancelled", ...extraUpdate } },
        { returnDocument: "after" }
    );

    if (!order) {
        return null;
    }

    await restoreStock(order.items);

    return order;
};

// Refunds a paid ONLINE order through Razorpay and records it in the database.
const refundOrderPayment = async (order) => {
    if (!order.paymentId) {
        throw new ApiError(400, "No payment found for this order");
    }

    let refund;

    try {
        refund = await razorpay.payments.refund(order.paymentId, {
            amount: Math.round(order.totalAmount * 100),
            notes: { orderId: order._id.toString() },
        });
    } catch (error) {
        const reason =
            error?.error?.description || error?.message || "Unknown error";

        throw new ApiError(502, `Razorpay refund failed: ${reason}`);
    }

    order.paymentStatus = "Refunded";
    order.refundId = refund.id;
    order.refundedAt = new Date();

    await order.save();

    await Payment.updateOne(
        { order: order._id },
        { $set: { status: "Refunded" } }
    );

    return order;
};

// Cancels ONLINE orders that were never paid, so their stock is not locked
// forever when a customer closes the Razorpay window.
const cancelExpiredUnpaidOrders = async () => {
    const cutoff = new Date(
        Date.now() - UNPAID_ORDER_EXPIRY_MINUTES * 60 * 1000
    );

    const staleOrders = await Order.find({
        paymentMethod: "ONLINE",
        paymentStatus: "Pending",
        orderStatus: "Pending",
        createdAt: { $lt: cutoff },
    }).select("_id");

    let cancelled = 0;

    for (const { _id } of staleOrders) {
        const order = await cancelOrderAtomically(
            { _id, paymentStatus: "Pending" },
            { paymentStatus: "Failed" }
        );

        if (order) {
            cancelled++;
        }
    }

    return cancelled;
};

export {
    CANCELLABLE_STATUSES,
    UNPAID_ORDER_EXPIRY_MINUTES,
    cancelOrderAtomically,
    refundOrderPayment,
    cancelExpiredUnpaidOrders,
};
