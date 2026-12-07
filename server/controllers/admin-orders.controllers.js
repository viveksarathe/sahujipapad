import mongoose from "mongoose";
import Order from "../model/order.model.js";
import { getRazorpayConfig, isRazorpayPaymentId, matchesOrderPayment, razorpayClient } from "../services/razorpay.service.js";
import Customer from "../model/customer.model.js";
import Product from "../model/product.model.js";

const statuses = ["PLACED", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"];
const pendingStatuses = ["PLACED", "CONFIRMED", "PROCESSING", "SHIPPED"];
const lowStockMax = 5;

export const listOrders = async (req, res) => {
    const { status, search } = req.query;
    if (status && !statuses.includes(status)) {
        return res.status(400).json({ message: "Invalid order status filter" });
    }

    const page = Math.min(100000, Math.max(1, parseInt(req.query.page, 10) || 1));
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const filter = status ? { status } : {};
    const term = typeof search === "string" ? search.trim().slice(0, 100) : "";
    if (term) {
        const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        const customerIds = await Customer.find({
            $or: [{ fullName: pattern }, { phone: pattern }]
        }).distinct("_id");
        filter.$or = [
            { "shippingAddress.fullName": pattern },
            { "shippingAddress.phone": pattern },
            { user: { $in: customerIds } }
        ];
        if (mongoose.isValidObjectId(term)) filter.$or.push({ _id: term });
    }

    const [orders, total] = await Promise.all([
        Order.find(filter).sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit).limit(limit)
            .populate("user", "fullName email phone").lean(),
        Order.countDocuments(filter)
    ]);
    return res.json({ orders, total, page, limit });
};

export const updateOrderStatus = async (req, res) => {
    const { id } = req.params;
    const { status, courierNotes } = req.body ?? {};
    if (!mongoose.isValidObjectId(id) || !statuses.includes(status)) {
        return res.status(400).json({ message: "Invalid order ID or status" });
    }
    if (courierNotes !== undefined &&
        (typeof courierNotes !== "string" || courierNotes.length > 1000)) {
        return res.status(400).json({ message: "Courier notes must be at most 1000 characters" });
    }

    const update = { status };
    if (courierNotes !== undefined) update.courierNotes = courierNotes.trim();
    const filter = { _id: id, dispatchStartedAt: null, paymentStatus: "PAID" };

    if (status === "CANCELLED") {
        const current = await Order.findById(id).select("totalAmount");
        if (!current) return res.status(404).json({ message: "Order not found" });
        filter.refundedAmount = { $gte: current.totalAmount };
    }
    const order = await Order.findOneAndUpdate(filter, { $set: update }, { returnDocument: "after" })
        .populate("user", "fullName email phone");
    if (order) return res.json({ order });
    if (!await Order.exists({ _id: id })) return res.status(404).json({ message: "Order not found" });
    return res.status(409).json({ message: status === "CANCELLED"
        ? "Verify a full refund before cancelling this paid order. A dispatch in progress must also finish."
        : "Order is unpaid or dispatch is in progress" });
};

export const syncOrderRefund = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ message: "Invalid order ID" });
    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ message: "Order not found" });
    const config = getRazorpayConfig();
    if (!config) return res.status(503).json({ message: "Payments are temporarily unavailable" });
    if (order.paymentStatus !== "PAID" || !isRazorpayPaymentId(order.razorpayPaymentId)) {
        return res.status(409).json({ message: "No captured payment to verify" });
    }
    try {
        const payment = await razorpayClient(config).payments.fetch(order.razorpayPaymentId);
        if (payment.id !== order.razorpayPaymentId || !matchesOrderPayment(order, payment, config.mode)) {
            return res.status(409).json({ message: "Razorpay payment does not match this order" });
        }
        if (payment.status !== "refunded" || payment.amount_refunded !== payment.amount ||
            payment.refund_status !== "full") {
            return res.status(409).json({ message: "Razorpay has not confirmed a full refund yet" });
        }
        const updated = await Order.findOneAndUpdate({
            _id: id, razorpayPaymentId: payment.id, dispatchStartedAt: null
        }, { $set: { refundedAmount: payment.amount / 100, refundCheckedAt: new Date() } },
        { returnDocument: "after" }).populate("user", "fullName email phone");
        if (!updated) return res.status(409).json({ message: "Dispatch is in progress. Retry after it finishes." });
        return res.json({ order: updated });
    } catch (error) {
        console.error("Refund verification failed", error.name, error.statusCode ?? "");
        return res.status(502).json({ message: "Could not verify the refund with Razorpay" });
    }
};

export const getStats = async (_req, res) => {
    const catalog = { archivedAt: null };
    const [revenue, totalOrders, completedOrders, pendingOrders, products, lowStockProducts] =
        await Promise.all([
            Order.aggregate([
                { $match: { paymentStatus: "PAID" } },
                { $group: { _id: null, amount: {
                    $sum: { $subtract: ["$totalAmount", { $ifNull: ["$refundedAmount", 0] }] }
                } } }
            ]),
            Order.countDocuments(),
            Order.countDocuments({ status: "DELIVERED" }),
            Order.countDocuments({ status: { $in: pendingStatuses } }),
            Product.countDocuments(catalog),
            Product.countDocuments({ ...catalog, stock: { $gte: 0, $lte: lowStockMax } })
        ]);
    return res.json({
        totalRevenue: revenue[0]?.amount ?? 0,
        totalOrders,
        completedOrders,
        pendingOrders,
        products,
        lowStockProducts,
        lowStockMax
    });
};
