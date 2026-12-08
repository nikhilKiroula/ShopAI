import { Order } from "../models/order.model.js";
import { Cart } from "../models/cart.model.js";
import { Address } from "../models/address.model.js";

import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildPagination, parsePagination } from "../utils/pagination.js";
import { computeFinalPrice } from "../utils/pricing-math.js";
import { reserveStock, restoreStock } from "../utils/stock.js";
import {
    cancelOrderAtomically,
    refundOrderPayment,
} from "../utils/orderService.js";

const FREE_SHIPPING_THRESHOLD = 1000;
const SHIPPING_CHARGE = 50;

const ORDER_STATUSES = [
    "Pending",
    "Confirmed",
    "Processing",
    "Shipped",
    "Delivered",
    "Cancelled",
];

const PAYMENT_STATUSES = ["Pending", "Paid", "Failed", "Refunded"];

// =====================================================
// Create New Order
// =====================================================

const createOrder = asyncHandler(async (req, res) => {
    const { addressId, paymentMethod } = req.body;

    if (!addressId) {
        throw new ApiError(400, "Address ID is required");
    }

    if (!["COD", "ONLINE"].includes(paymentMethod)) {
        throw new ApiError(400, "Payment method must be COD or ONLINE");
    }

    const cart = await Cart.findOne({
        user: req.user._id,
    }).populate("items.product");

    if (!cart || cart.items.length === 0) {
        throw new ApiError(400, "Cart is empty");
    }

    // The address must belong to the logged-in user
    const address = await Address.findOne({
        _id: addressId,
        user: req.user._id,
    });

    if (!address) {
        throw new ApiError(404, "Address not found");
    }

    const orderItems = [];
    let subtotal = 0;

    for (const item of cart.items) {
        const product = item.product;

        // Product may have been deleted after being added to the cart
        if (!product) {
            throw new ApiError(
                404,
                "A product in your cart is no longer available. Please refresh your cart."
            );
        }

        if (!product.isActive) {
            throw new ApiError(400, `${product.name} is not available`);
        }

        if (product.stock < item.quantity) {
            throw new ApiError(
                400,
                `Insufficient stock for ${product.name}`
            );
        }

        // Customers pay the discounted price that is live right now
        const unitPrice = computeFinalPrice(
            product.price,
            product.discountPercent
        );

        subtotal += unitPrice * item.quantity;

        // Snapshot of the product at the time of purchase
        orderItems.push({
            product: product._id,
            name: product.name,
            image: product.images?.[0]?.url || "",
            price: unitPrice,
            quantity: item.quantity,
        });
    }

    const shippingCharge =
        subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_CHARGE;

    const totalAmount = subtotal + shippingCharge;

    // Take the stock first. This is a conditional, atomic update per product,
    // so concurrent orders can never push stock below zero.
    await reserveStock(orderItems);

    let order;

    try {
        order = await Order.create({
            user: req.user._id,

            items: orderItems,

            // Address snapshot: later address edits must not change old orders
            shippingAddress: {
                fullName: address.fullName,
                phone: address.phone,
                addressLine: address.addressLine,
                city: address.city,
                state: address.state,
                postalCode: address.postalCode,
                country: address.country,
            },

            subtotal,
            shippingCharge,
            totalAmount,

            // COD stays pending until delivery. Online orders are marked paid
            // only after the Razorpay payment is verified.
            paymentMethod,
            paymentStatus: "Pending",
            orderStatus: "Pending",
        });
    } catch (error) {
        await restoreStock(orderItems);
        throw error;
    }

    await Cart.updateOne(
        { user: req.user._id },
        { $set: { items: [] } }
    );

    const populatedOrder = await Order.findById(order._id).populate(
        "items.product",
        "name price images"
    );

    return res
        .status(201)
        .json(
            new ApiResponse(
                201,
                populatedOrder,
                "Order created successfully"
            )
        );
});

// =====================================================
// Get My Orders
// =====================================================

const getMyOrders = asyncHandler(async (req, res) => {
    const orders = await Order.find({
        user: req.user._id,
    })
        .populate("items.product", "name price images")
        .sort({ createdAt: -1 });

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                orders,
                "Orders fetched successfully"
            )
        );
});

// =====================================================
// Get Single Order
// =====================================================

const getOrder = asyncHandler(async (req, res) => {
    const { orderId } = req.params;

    // Filtering by user too, so one user can never read another user's order
    const order = await Order.findOne({
        _id: orderId,
        user: req.user._id,
    }).populate("items.product", "name price images");

    if (!order) {
        throw new ApiError(404, "Order not found");
    }

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                order,
                "Order fetched successfully"
            )
        );
});

// =====================================================
// Cancel Order (customer)
// =====================================================

const cancelOrder = asyncHandler(async (req, res) => {
    const { orderId } = req.params;

    const order = await Order.findOne({
        _id: orderId,
        user: req.user._id,
    });

    if (!order) {
        throw new ApiError(404, "Order not found");
    }

    // A successful online payment can only be cancelled together with a real
    // Razorpay refund, which an admin triggers.
    if (
        order.paymentMethod === "ONLINE" &&
        order.paymentStatus === "Paid"
    ) {
        throw new ApiError(
            400,
            "Paid online orders cannot be cancelled here. Please contact support for a refund."
        );
    }

    // Conditional update: only succeeds while the order is still cancellable,
    // and the stock is restored exactly once.
    const cancelledOrder = await cancelOrderAtomically({
        _id: orderId,
        user: req.user._id,
        $nor: [{ paymentMethod: "ONLINE", paymentStatus: "Paid" }],
    });

    if (!cancelledOrder) {
        throw new ApiError(400, "Order cannot be cancelled");
    }

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                cancelledOrder,
                "Order cancelled successfully"
            )
        );
});

// =====================================================
// Admin: list orders (paginated, filterable)
// =====================================================

const getAllOrders = asyncHandler(async (req, res) => {
    const { status, paymentStatus } = req.query;
    const pagination = parsePagination(req.query, 20);

    const filter = {};

    if (typeof status === "string" && ORDER_STATUSES.includes(status)) {
        filter.orderStatus = status;
    }

    if (
        typeof paymentStatus === "string" &&
        PAYMENT_STATUSES.includes(paymentStatus)
    ) {
        filter.paymentStatus = paymentStatus;
    }

    const [orders, total] = await Promise.all([
        Order.find(filter)
            .populate("user", "name email")
            .populate("items.product", "name price images")
            .sort({ createdAt: -1 })
            .skip(pagination.skip)
            .limit(pagination.limit),
        Order.countDocuments(filter),
    ]);

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                orders,
                "All orders fetched successfully",
                buildPagination(pagination, total)
            )
        );
});

// Get single order for admin
const getAdminOrderById = asyncHandler(async (req, res) => {
    const { orderId } = req.params;

    const order = await Order.findById(orderId)
        .populate("user", "name email")
        .populate("items.product", "name price images");

    if (!order) {
        throw new ApiError(404, "Order not found");
    }

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                order,
                "Order fetched successfully"
            )
        );
});

// Re-reads an order with the user and product details the admin screens show
const findPopulatedAdminOrder = (orderId) =>
    Order.findById(orderId)
        .populate("user", "name email")
        .populate("items.product", "name price images");

// =====================================================
// Admin: update order status
// =====================================================

const allowedTransitions = {
    Pending: ["Confirmed", "Cancelled"],
    Confirmed: ["Processing", "Cancelled"],
    Processing: ["Shipped", "Cancelled"],
    Shipped: ["Delivered"],
};

const updateOrderStatus = asyncHandler(async (req, res) => {
    const { orderId } = req.params;
    const { orderStatus } = req.body;

    if (!ORDER_STATUSES.includes(orderStatus)) {
        throw new ApiError(400, "Invalid order status");
    }

    const order = await Order.findById(orderId);

    if (!order) {
        throw new ApiError(404, "Order not found");
    }

    const currentStatus = order.orderStatus;

    if (currentStatus === "Delivered") {
        throw new ApiError(400, "Delivered order cannot be updated");
    }

    if (currentStatus === "Cancelled") {
        throw new ApiError(400, "Cancelled order cannot be updated");
    }

    if (!allowedTransitions[currentStatus]?.includes(orderStatus)) {
        throw new ApiError(
            400,
            `Order cannot move from ${currentStatus} to ${orderStatus}`
        );
    }

    // An online order that was never paid must not be shipped
    if (
        orderStatus !== "Cancelled" &&
        order.paymentMethod === "ONLINE" &&
        order.paymentStatus !== "Paid"
    ) {
        throw new ApiError(
            400,
            "Online payment for this order is still pending"
        );
    }

    let updatedOrder;

    if (orderStatus === "Cancelled") {
        // Restores the stock exactly once, even if the customer cancels at the
        // same moment.
        updatedOrder = await cancelOrderAtomically({
            _id: orderId,
            orderStatus: currentStatus,
        });
    } else {
        const update = { orderStatus };

        // Cash is collected on delivery, so a delivered COD order is paid
        if (
            orderStatus === "Delivered" &&
            order.paymentMethod === "COD" &&
            order.paymentStatus !== "Paid"
        ) {
            update.paymentStatus = "Paid";
            update.paidAt = new Date();
        }

        updatedOrder = await Order.findOneAndUpdate(
            { _id: orderId, orderStatus: currentStatus },
            { $set: update },
            { returnDocument: "after" }
        );
    }

    if (!updatedOrder) {
        throw new ApiError(
            409,
            "Order was changed by someone else. Please refresh and try again."
        );
    }

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                await findPopulatedAdminOrder(updatedOrder._id),
                "Order status updated successfully"
            )
        );
});

// =====================================================
// Admin: refund a paid, cancelled online order (via Razorpay)
// =====================================================

const refundOrder = asyncHandler(async (req, res) => {
    const { orderId } = req.params;

    const order = await Order.findById(orderId);

    if (!order) {
        throw new ApiError(404, "Order not found");
    }

    if (order.orderStatus !== "Cancelled") {
        throw new ApiError(400, "Only cancelled orders can be refunded");
    }

    if (order.paymentStatus === "Refunded") {
        throw new ApiError(400, "Order has already been refunded");
    }

    if (order.paymentStatus !== "Paid") {
        throw new ApiError(400, "Order is not eligible for refund");
    }

    if (order.paymentMethod !== "ONLINE") {
        throw new ApiError(400, "Only online payments can be refunded");
    }

    // Money really goes back through Razorpay; the order is only marked
    // "Refunded" after Razorpay accepted the refund.
    const refundedOrder = await refundOrderPayment(order);

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                await findPopulatedAdminOrder(refundedOrder._id),
                "Order refunded successfully"
            )
        );
});

export {
    createOrder,
    getMyOrders,
    getOrder,
    cancelOrder,
    getAllOrders,
    getAdminOrderById,
    updateOrderStatus,
    refundOrder,
};
