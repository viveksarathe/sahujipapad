import mongoose from "mongoose";
import Order from "../model/order.model.js";
import Product from "../model/product.model.js";

export const RESERVATION_SECONDS = 15 * 60;

export class StockUnavailable extends Error {}

export function productQuantities(items) {
    const quantities = new Map();
    for (const item of items) {
        const id = String(item.product);
        quantities.set(id, (quantities.get(id) ?? 0) + item.quantity);
    }
    return [...quantities].sort(([a], [b]) => a.localeCompare(b));
}

export function reserveStock(order) {
    return mongoose.connection.transaction(async session => {
        for (const [id, quantity] of productQuantities(order.items)) {
            const result = await Product.updateOne({
                _id: id, archivedAt: null, stock: { $gte: quantity }
            }, { $inc: { stock: -quantity } }, { session });
            if (!result.matchedCount) throw new StockUnavailable("Stock changed. Review your cart and try again.");
        }
        await order.save({ session });
    });
}

export function releaseStock(orderId, expiredAt) {
    return mongoose.connection.transaction(async session => {
        const selector = { _id: orderId, reservationStatus: "HELD", paymentStatus: "PENDING" };
        if (expiredAt) selector.reservationExpiresAt = { $lte: expiredAt };
        const order = await Order.findOneAndUpdate(selector,
            { $set: { reservationStatus: "RELEASED" } }, { session });
        if (!order) return;
        for (const [id, quantity] of productQuantities(order.items)) {
            await Product.updateOne({ _id: id, archivedAt: null },
                { $inc: { stock: quantity } }, { session });
        }
    });
}

export async function releaseExpiredStock() {
    const now = new Date();
    const expired = await Order.find({
        reservationStatus: "HELD", paymentStatus: "PENDING", reservationExpiresAt: { $lte: now }
    }).sort({ reservationExpiresAt: 1 }).limit(100).select("_id").lean();
    for (const order of expired) await releaseStock(order._id, now);
}

export function startReservationCleanup() {
    let running = false;
    async function sweep() {
        if (running) return;
        running = true;
        try {
            await releaseExpiredStock();
        } catch (error) {
            console.error("Stock reservation cleanup failed", error.message);
        } finally {
            running = false;
        }
    }
    void sweep();
    setInterval(sweep, 60_000).unref();
}
