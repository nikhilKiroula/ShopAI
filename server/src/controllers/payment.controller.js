import crypto from "crypto";

import razorpay from "../config/razorpay.js";

import { Order } from "../models/order.model.js";
import { Payment } from "../models/payment.model.js";

import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { refundOrderPayment } from "../utils/orderService.js";


// Constant-time comparison so signatures cannot be guessed byte by byte
const safeEqual = (a, b) => {
    const bufferA = Buffer.from(String(a));
    const bufferB = Buffer.from(String(b));

    return (
        bufferA.length === bufferB.length &&
        crypto.timingSafeEqual(bufferA, bufferB)
    );
};

// Create Razorpay Order
const createPaymentOrder = asyncHandler(async (req, res) => {
    const { orderId } = req.body;

    if (!orderId) {
        throw new ApiError(
            400,
            "Order ID is required"
        );
    }

    const order = await Order.findOne({
        _id: orderId,
        user: req.user._id,
    });

    if (!order) {
        throw new ApiError(
            404,
            "Order not found"
        );
    }

    if (order.orderStatus === "Cancelled") {
        throw new ApiError(
            400,
            "Cannot make payment for cancelled order"
        );
    }

    if (order.paymentStatus === "Paid") {
        throw new ApiError(
            400,
            "Order is already paid"
        );
    }

    if (order.paymentMethod !== "ONLINE") {
        throw new ApiError(
            400,
            "Razorpay payment is only available for ONLINE orders"
        );
    }

    const existingPayment = await Payment.findOne({
        order: order._id,
    });

    if (existingPayment && existingPayment.status === "Created") {
        return res
            .status(200)
            .json(
                new ApiResponse(
                    200,
                    {
                        paymentId: existingPayment._id,
                        razorpayOrderId:
                            existingPayment.razorpayOrderId,
                        // Razorpay Checkout expects the amount in paise.
                        amount: Math.round(existingPayment.amount * 100),
                        currency: "INR",
                        keyId:
                            process.env.RAZORPAY_KEY_ID,
                    },
                    "Payment order already exists"
                )
            );
    }

    const razorpayOrder = await razorpay.orders.create({
        amount: Math.round(order.totalAmount * 100),
        currency: "INR",
        receipt: order._id.toString(),
    });

    // A failed attempt must get a fresh Razorpay order before retrying.
    const payment = existingPayment
        ? await Payment.findByIdAndUpdate(
            existingPayment._id,
            {
                razorpayOrderId: razorpayOrder.id,
                razorpayPaymentId: null,
                razorpaySignature: null,
                amount: order.totalAmount,
                status: "Created",
            },
            { returnDocument: "after" }
        )
        : await Payment.create({
            user: req.user._id,
            order: order._id,
            razorpayOrderId: razorpayOrder.id,
            amount: order.totalAmount,
            status: "Created",
        });

    return res
        .status(201)
        .json(
            new ApiResponse(
                201,
                {
                    paymentId: payment._id,
                    razorpayOrderId:
                        razorpayOrder.id,
                    amount: razorpayOrder.amount,
                    currency: "INR",
                    keyId:
                        process.env.RAZORPAY_KEY_ID,
                },
                "Payment order created successfully"
            )
        );
});


// Confirms with Razorpay that the money was really captured for the right
// order and amount, then marks the payment and the order as paid.
// Used by both the browser verify call and the Razorpay webhook, and safe to
// run more than once for the same payment.
const confirmPayment = async ({
    payment,
    razorpayPaymentId,
    razorpaySignature = null,
}) => {
    const order = await Order.findById(payment.order);

    if (!order) {
        throw new ApiError(404, "Order not found");
    }

    if (payment.status === "Paid" || payment.status === "Refunded") {
        return { payment, order, cancelled: false };
    }

    let razorpayPayment;

    try {
        razorpayPayment = await razorpay.payments.fetch(razorpayPaymentId);
    } catch {
        throw new ApiError(
            502,
            "Could not verify the payment with Razorpay"
        );
    }

    const expectedAmount = Math.round(order.totalAmount * 100);

    if (razorpayPayment.order_id !== payment.razorpayOrderId) {
        throw new ApiError(400, "Payment does not belong to this order");
    }

    if (razorpayPayment.amount !== expectedAmount) {
        throw new ApiError(400, "Payment amount does not match the order");
    }

    // Accounts without auto-capture leave payments "authorized"
    if (razorpayPayment.status === "authorized") {
        razorpayPayment = await razorpay.payments.capture(
            razorpayPaymentId,
            expectedAmount,
            "INR"
        );
    }

    if (razorpayPayment.status !== "captured") {
        throw new ApiError(400, "Payment has not been completed");
    }

    // Only one caller (browser or webhook) gets to flip the payment to Paid
    const claimedPayment = await Payment.findOneAndUpdate(
        { _id: payment._id, status: { $in: ["Created", "Failed"] } },
        {
            $set: {
                status: "Paid",
                razorpayPaymentId,
                razorpaySignature,
            },
        },
        { returnDocument: "after" }
    );

    if (!claimedPayment) {
        const latestPayment = await Payment.findById(payment._id);

        return { payment: latestPayment, order, cancelled: false };
    }

    await Order.updateOne(
        { _id: order._id, paymentStatus: { $in: ["Pending", "Failed"] } },
        {
            $set: {
                paymentStatus: "Paid",
                paymentId: razorpayPaymentId,
                paidAt: new Date(),
            },
        }
    );

    await Order.updateOne(
        { _id: order._id, orderStatus: "Pending" },
        { $set: { orderStatus: "Confirmed" } }
    );

    let updatedOrder = await Order.findById(order._id);

    // The order was cancelled (e.g. payment window expired) before the money
    // arrived. Give the money back instead of keeping it.
    if (updatedOrder.orderStatus === "Cancelled") {
        try {
            updatedOrder = await refundOrderPayment(updatedOrder);
        } catch (error) {
            console.error(
                `Auto-refund failed for order ${updatedOrder._id}:`,
                error.message
            );
        }

        return {
            payment: claimedPayment,
            order: updatedOrder,
            cancelled: true,
        };
    }

    return { payment: claimedPayment, order: updatedOrder, cancelled: false };
};

const verifyPayment = asyncHandler(async (req, res) => {
    const {
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
    } = req.body;

    if (
        typeof razorpayOrderId !== "string" ||
        typeof razorpayPaymentId !== "string" ||
        typeof razorpaySignature !== "string" ||
        !razorpayOrderId ||
        !razorpayPaymentId ||
        !razorpaySignature
    ) {
        throw new ApiError(
            400,
            "Payment verification details are required"
        );
    }

    const payment = await Payment.findOne({
        razorpayOrderId,
        user: req.user._id,
    });

    if (!payment) {
        throw new ApiError(
            404,
            "Payment record not found"
        );
    }

    if (payment.status === "Paid") {
        const order = await Order.findOne({
            _id: payment.order,
            user: req.user._id,
        });

        return res.status(200).json(
            new ApiResponse(
                200,
                { payment, order },
                "Payment is already verified"
            )
        );
    }

    const generatedSignature = crypto
        .createHmac(
            "sha256",
            process.env.RAZORPAY_KEY_SECRET
        )
        .update(
            `${razorpayOrderId}|${razorpayPaymentId}`
        )
        .digest("hex");

    if (!safeEqual(generatedSignature, razorpaySignature)) {
        await Payment.updateOne(
            { _id: payment._id, status: "Created" },
            { $set: { status: "Failed" } }
        );

        throw new ApiError(
            400,
            "Invalid payment signature"
        );
    }

    const result = await confirmPayment({
        payment,
        razorpayPaymentId,
        razorpaySignature,
    });

    if (result.cancelled) {
        throw new ApiError(
            409,
            "This order was cancelled before the payment completed. Your payment will be refunded."
        );
    }

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                {
                    payment: result.payment,
                    order: result.order,
                },
                "Payment verified successfully"
            )
        );
});

// Razorpay server-to-server notification. Confirms the payment even if the
// customer closed the browser before the verify call happened.
const razorpayWebhook = async (req, res) => {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!secret) {
        console.error("RAZORPAY_WEBHOOK_SECRET is not configured");

        return res.status(503).json({
            success: false,
            message: "Webhook is not configured",
        });
    }

    const signature = req.headers["x-razorpay-signature"];
    const rawBody = req.body;

    if (!signature || !Buffer.isBuffer(rawBody)) {
        return res.status(400).json({
            success: false,
            message: "Invalid webhook request",
        });
    }

    const expectedSignature = crypto
        .createHmac("sha256", secret)
        .update(rawBody)
        .digest("hex");

    if (!safeEqual(expectedSignature, signature)) {
        return res.status(400).json({
            success: false,
            message: "Invalid webhook signature",
        });
    }

    try {
        const event = JSON.parse(rawBody.toString("utf8"));

        if (["payment.captured", "order.paid"].includes(event.event)) {
            const entity = event.payload?.payment?.entity;

            const payment = entity?.order_id
                ? await Payment.findOne({ razorpayOrderId: entity.order_id })
                : null;

            if (payment) {
                await confirmPayment({
                    payment,
                    razorpayPaymentId: entity.id,
                });
            }
        }

        return res.status(200).json({ success: true });
    } catch (error) {
        console.error("Razorpay webhook error:", error.message);

        // 4xx errors will never succeed on retry, so acknowledge them.
        // Anything else returns 500 so Razorpay delivers the event again.
        const retryable = !(
            error instanceof ApiError && error.statusCode < 500
        );

        return res.status(retryable ? 500 : 200).json({
            success: false,
            message: "Webhook processing failed",
        });
    }
};

export {
    createPaymentOrder,
    verifyPayment,
    razorpayWebhook,
};
