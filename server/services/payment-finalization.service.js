import mongoose from "mongoose";
import Customer from "../model/customer.model.js";
import Order from "../model/order.model.js";
import Product from "../model/product.model.js";
import { productQuantities } from "./stock-reservations.service.js";
import { matchesOrderPayment } from "./razorpay.service.js";

export function finalizeCapturedPayment(orderId, payment, mode) {
    return mongoose.connection.transaction(async session => {
        const order = await Order.findById(orderId).session(session);
        if (!order || !matchesOrderPayment(order, payment, mode) ||
            payment.status !== "captured") return null;

        if (order.paymentStatus === "PAID") {
            if (order.razorpayPaymentId !== payment.id) return null;
            // A confirmed legacy payment can be recorded without adjusting stock again.
            if (!order.paymentVerifiedAt) {
                order.paymentVerifiedAt = new Date();
                order.paymentMode = mode;
                await order.save({ session });
            }
            return order;
        }

        const reserved = order.reservationStatus === "HELD";
        const quantities = new Map(productQuantities(order.items));
        let canFulfill = reserved;
        if (!reserved) {
            const products = await Product.find({
                _id: { $in: [...quantities.keys()] }, archivedAt: null
            }).select("stock").session(session);
            canFulfill = quantities.size > 0 && products.length === quantities.size &&
                products.every(product => product.stock >= quantities.get(product.id));
        }
        if (reserved) order.reservationStatus = "CONSUMED";

        order.paymentStatus = "PAID";
        order.razorpayPaymentId = payment.id;
        order.paymentVerifiedAt = new Date();
        order.paymentMode = mode;
        if (order.status === "PENDING_PAYMENT") order.status = "PLACED";
        if (!canFulfill) order.fulfillmentHold = "Stock unavailable after payment";
        // Write the order inside the same transaction as inventory and cart.
        await order.save({ session });

        if (canFulfill && !reserved) {
            for (const [id, quantity] of quantities) {
                const result = await Product.updateOne({
                    _id: id, archivedAt: null, stock: { $gte: quantity }
                }, { $inc: { stock: -quantity } }, { session });
                if (result.matchedCount !== 1) throw new Error("Order inventory changed during confirmation");
            }
        }

        const customer = await Customer.findById(order.user).session(session);
        if (customer) {
            const purchasedLines = new Map(order.items.filter(item => item.cartItem)
                .map(item => [item.cartItem.toString(), item.quantity]));
            if (purchasedLines.size > 0) {
                for (const item of customer.cart) {
                    item.quantity -= purchasedLines.get(item.id) ?? 0;
                }
                customer.cart = customer.cart.filter(item => item.quantity > 0);
                await customer.save({ session });
            }
        }
        return order;
    });
}
