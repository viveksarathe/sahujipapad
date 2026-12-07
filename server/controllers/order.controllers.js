import { timingSafeEqual } from "node:crypto";
import {
    RESERVATION_SECONDS, StockUnavailable, releaseExpiredStock, releaseStock, reserveStock
} from "../services/stock-reservations.service.js";
import mongoose from "mongoose";
import { getRazorpayConfig, isRazorpayOrderId, razorpayClient } from "../services/razorpay.service.js";
import orderModel from "../model/order.model.js";
import productModel from "../model/product.model.js";
import {
    checkPincodeServiceability,
    createShiprocketOrder,
    trackShipment
} from "../services/shiprocket.service.js";

// 1. Create Payment Order (POST /orders/create-payment-order)
export const createPaymentOrder = async (req, res) => {
    try {
        const config = getRazorpayConfig();
        if (!config) {
            return res.status(503).json({ message: "Payments are temporarily unavailable" });
        }
        if (config.mode === "live" && (process.env.LIVE_CHECKOUT_ENABLED !== "true" ||
            !process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || !process.env.SHIPROCKET_PICKUP_PINCODE?.trim())) {
            return res.status(503).json({ message: "Checkout is temporarily unavailable" });
        }
        const customer = req.customer;
        const { shippingAddress, expectedTotalPaise } = req.body ?? {};

        // 1. Validate shipping address
        if (!shippingAddress) {
            return res.status(400).json({
                success: false,
                message: "Shipping address is required"
            });
        }

        const addressLine1 = shippingAddress.addressLine1 || shippingAddress.address;
        const { fullName, phone, city, state, pincode } = shippingAddress;

        if (!fullName || !phone || !addressLine1 || !city || !state || !pincode) {
            return res.status(400).json({
                success: false,
                message: "All shipping address fields are required (fullName, phone, addressLine1, city, state, pincode)"
            });
        }

        if (typeof pincode !== "string" || !/^[1-9][0-9]{5}$/.test(pincode.trim())) {
            return res.status(400).json({ message: "Enter a valid delivery pincode." });
        }

        // 2. Load User Cart and check if empty
        if (!customer.cart || customer.cart.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Cart is empty. Cannot create an order with an empty cart."
            });
        }

        await releaseExpiredStock();

        // 3. Load latest product data, verify existence & stock, build snapshot
        const orderItems = [];
        let subtotal = 0;

        for (const cartItem of customer.cart) {
            const productId = cartItem.product?._id || cartItem.product;

            if (!mongoose.isValidObjectId(productId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid product ID found in cart"
                });
            }

            // Always fetch current price & stock from DB — do NOT trust frontend values
            const product = await productModel.findById(productId);

            if (!product || product.archivedAt) {
                return res.status(404).json({
                    success: false,
                    message: `Product with ID ${productId} no longer exists`
                });
            }

            // Verify requested quantity against latest available stock
            if (!Number.isSafeInteger(cartItem.quantity) || cartItem.quantity < 1 ||
                cartItem.quantity > product.stock) {
                return res.status(400).json({
                    success: false,
                    message: `Insufficient stock for ${product.name}.`
                });
            }

            const itemPrice = product.price;
            const itemTotal = itemPrice * cartItem.quantity;
            subtotal += itemTotal;

            // Build snapshot
            orderItems.push({
                product: product._id,
                cartItem: cartItem._id,
                name: product.name,
                price: itemPrice,
                quantity: cartItem.quantity,
                image: product.image,
                packSize: product.packSize || product.name.match(/\b\d+(?:\.\d+)?\s*(?:kg|g)\b/i)?.[0]
            });
        }

        // Calculate the payable amount from current database prices.
        const subtotalPaise = Math.round(subtotal * 100);
        const deliveryFeePaise = subtotalPaise >= 49900 ? 0 : 6000;
        const amountInPaise = subtotalPaise + deliveryFeePaise;
        if (!Number.isSafeInteger(amountInPaise) || subtotalPaise <= 0) {
            return res.status(400).json({ message: "Invalid order amount" });
        }
        if (expectedTotalPaise !== undefined && expectedTotalPaise !== amountInPaise) {
            return res.status(409).json({
                message: "Your cart total changed. Review the updated total before paying."
            });
        }

        const units = orderItems.reduce((sum, item) => sum + item.quantity, 0);
        const delivery = await checkPincodeServiceability({
            deliveryPincode: pincode,
            weight: Math.max(0.4, Number((units * 0.35 + 0.1).toFixed(2))),
            allowSimulation: config.mode === "test"
        });
        if (!delivery.success || (config.mode === "live" && delivery.mode !== "live")) {
            return res.status(503).json({ message: "Delivery could not be checked. Please try again." });
        }
        if (!delivery.serviceable) {
            return res.status(422).json({ message: "Delivery is unavailable for this pincode." });
        }

        // Create the pending order with the pricing that will be charged.
        const newOrder = new orderModel({
            user: customer._id,
            items: orderItems,
            shippingAddress: {
                fullName,
                phone,
                addressLine1,
                city,
                state,
                pincode: pincode.trim()
            },
            itemSubtotal: subtotalPaise / 100,
            deliveryFee: deliveryFeePaise / 100,
            totalAmount: amountInPaise / 100,
            paymentMode: config.mode,
            paymentStatus: "PENDING",
            status: "PENDING_PAYMENT",
            reservationStatus: "HELD",
            reservationExpiresAt: new Date(Date.now() + RESERVATION_SECONDS * 1000)
        });

        await reserveStock(newOrder);

        let gatewayOrder;
        try {
            gatewayOrder = await razorpayClient(config).orders.create({
                amount: amountInPaise,
                currency: "INR",
                receipt: String(newOrder._id)
            });
        } catch (error) {
            console.error("Razorpay order creation failed", error.name, error.statusCode ?? "");
            await releaseStock(newOrder._id);
            return res.status(502).json({ message: "Could not start payment. Please try again." });
        }
        if (!isRazorpayOrderId(gatewayOrder?.id) ||
            gatewayOrder.amount !== amountInPaise || gatewayOrder.currency !== "INR") {
            await releaseStock(newOrder._id);
            return res.status(502).json({ message: "Payment provider returned unexpected order details" });
        }

        const readyOrder = await orderModel.findOneAndUpdate({
            _id: newOrder._id, reservationStatus: "HELD", reservationExpiresAt: { $gt: new Date() }
        }, { $set: { razorpayOrderId: gatewayOrder.id } }, { returnDocument: "after" });
        if (!readyOrder) {
            return res.status(409).json({ message: "Your checkout expired. Start checkout again." });
        }

        // 6. Return checkout data
        return res.status(201).json({
            success: true,
            message: "Payment order created successfully",
            order: readyOrder,
            razorpayOrderId: gatewayOrder.id,
            amount: amountInPaise,
            currency: "INR",
            key: config.keyId
        });

    } catch (error) {
        if (error instanceof StockUnavailable) {
            return res.status(409).json({ message: error.message });
        }
        console.error("Error in createPaymentOrder:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error while creating payment order",
            error: error.message
        });
    }
};

// 3. Get User Orders (GET /orders)
export const getUserOrders = async (req, res) => {
    try {
        const orders = await orderModel
            .find({ user: req.customer._id })
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            orders
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch orders",
            error: error.message
        });
    }
};

// 4. Get Single Order by ID (GET /orders/:id)
export const getOrderById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID"
            });
        }

        const order = await orderModel.findOne({
            _id: id,
            user: req.customer._id
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        return res.status(200).json({
            success: true,
            order
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch order",
            error: error.message
        });
    }
};

// 5. Check Pincode Delivery Serviceability (GET /orders/delivery/check-serviceability?pincode=...)
export const checkDeliveryServiceability = async (req, res) => {
    try {
        const pincode = req.query.pincode || req.params.pincode;
        if (!pincode) {
            return res.status(400).json({
                success: false,
                serviceable: false,
                message: "Pincode is required to check courier serviceability"
            });
        }

        const result = await checkPincodeServiceability({
            deliveryPincode: pincode,
            allowSimulation: getRazorpayConfig()?.mode === "test"
        });
        return res.status(200).json(result);
    } catch (error) {
        return res.status(500).json({
            success: false,
            serviceable: false,
            message: "Failed to check delivery serviceability",
            error: error.message
        });
    }
};

// 6. Get Real-Time Order Tracking (GET /orders/:id/track)
export const getOrderTracking = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID format"
            });
        }

        const order = await orderModel.findOne({
            _id: id,
            user: req.customer._id
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        const tracking = await trackShipment({
            awbCode: order.shiprocket?.awbCode,
            orderId: order._id,
            shiprocketOrderId: order.shiprocket?.orderId
        });

        if (!tracking.success) {
            return res.status(503).json({ message: "Live tracking is temporarily unavailable" });
        }
        return res.status(200).json({
            success: true,
            orderId: order._id,
            orderStatus: order.status,
            shiprocket: order.shiprocket,
            tracking
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve shipment tracking",
            error: error.message
        });
    }
};

const dispatchableStatuses = ["PLACED", "CONFIRMED", "PROCESSING"];

const dispatchShipment = async (id, customer) => {
    const unsent = [
        { "shiprocket.orderId": { $in: [null, ""] } },
        { "shiprocket.awbCode": /^SR-AWB-DEL-/ }
    ];
    const order = await orderModel.findOneAndUpdate({
        _id: id,
        status: { $in: dispatchableStatuses },
        paymentStatus: "PAID",
        paymentMode: "live",
        paymentVerifiedAt: { $type: "date" },
        fulfillmentHold: null,
        refundedAmount: { $in: [null, 0] },
        $or: unsent,
        dispatchStartedAt: null
    }, { $set: { dispatchStartedAt: new Date() } });
    if (!order) return null;

    try {
        const result = await createShiprocketOrder(order, customer);
        if (result?.mode !== "live") {
            throw new Error("Shiprocket could not create a live shipment. Check the connection and try again.");
        }
        if (!result?.success || !result.orderId) {
            throw new Error(result?.message || "Shiprocket did not return an order ID");
        }

        return await orderModel.findByIdAndUpdate(id, {
            $set: {
                status: "CONFIRMED",
                shiprocket: {
                    orderId: String(result.orderId),
                    shipmentId: String(result.shipmentId || ""),
                    awbCode: result.awbCode,
                    courierName: result.courierName,
                    courierCompanyId: result.courierCompanyId,
                    status: result.status || "CONFIRMED",
                    trackingUrl: result.trackingUrl,
                    etd: result.etd,
                    simulated: result.mode === "simulated"
                }
            },
            $unset: { dispatchStartedAt: "" }
        }, { new: true });
    } catch (error) {
        await orderModel.updateOne({ _id: id }, { $unset: { dispatchStartedAt: "" } });
        throw error;
    }
};

export const dispatchOrderToShiprocket = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ message: "Invalid order ID" });
    }

    const order = await orderModel.findById(id).populate("user", "email");
    if (!order) return res.status(404).json({ message: "Order not found" });

    try {
        const dispatched = await dispatchShipment(id, order.user);
        if (!dispatched) {
            return res.status(409).json({
                message: "Dispatch requires a verified live payment, available stock, and an eligible shipment"
            });
        }
        return res.json({ success: true, order: dispatched, shiprocket: dispatched.shiprocket });
    } catch (error) {
        return res.status(502).json({ message: error.message });
    }
};

// Shiprocket sends the configured security token as x-api-key.
export const handleShiprocketWebhook = async (req, res) => {
    const secret = process.env.SHIPROCKET_WEBHOOK_SECRET?.trim();
    if (!secret) return res.sendStatus(503);
    const provided = Buffer.from(req.get("x-api-key") ?? "");
    const expected = Buffer.from(secret);
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
        return res.sendStatus(401);
    }

    const { awb, current_status: currentStatus, order_id: orderId } = req.body ?? {};
    if (typeof currentStatus !== "string" ||
        (!["string", "number"].includes(typeof awb) && !["string", "number"].includes(typeof orderId))) {
        return res.sendStatus(400);
    }
    const shipment = awb ? { "shiprocket.awbCode": String(awb) }
        : { "shiprocket.orderId": String(orderId) };
    const status = currentStatus.trim().toUpperCase();
    const inTransit = ["IN TRANSIT", "OUT FOR DELIVERY", "PICKED UP"].includes(status);
    if (!inTransit && status !== "DELIVERED") return res.sendStatus(200);
    const allowed = ["PLACED", "CONFIRMED", "PROCESSING", "SHIPPED"];
    try {
        await orderModel.updateOne({ ...shipment, status: { $in: allowed } }, {
            $set: {
                status: status === "DELIVERED" ? "DELIVERED" : "SHIPPED",
                "shiprocket.status": status
            }
        });
        return res.sendStatus(200);
    } catch (error) {
        console.error("Shiprocket webhook processing failed:", error.message);
        return res.sendStatus(503);
    }
};
