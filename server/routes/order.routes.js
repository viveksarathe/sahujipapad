import express from "express";
import adminMiddleware from "../middleware/admin.middleware.js";
import { listOrders, updateOrderStatus, syncOrderRefund, getStats } from "../controllers/admin-orders.controllers.js";
import { verifyPayment } from "../controllers/payment.controllers.js";
import authMiddleware from "../middleware/auth.middleware.js";
import {
    createPaymentOrder,
    getUserOrders,
    getOrderById,
    checkDeliveryServiceability,
    getOrderTracking,
    dispatchOrderToShiprocket,
    handleShiprocketWebhook
} from "../controllers/order.controllers.js";

const orderRoutes = express.Router();

// Delivery & Pincode Serviceability Check (Publicly accessible during checkout/browsing)
orderRoutes.get("/delivery/check-serviceability", checkDeliveryServiceability);

// Shiprocket Webhook (Shiprocket sends automated event notifications)
orderRoutes.post("/delivery/events", handleShiprocketWebhook);
orderRoutes.post("/shiprocket/webhook", handleShiprocketWebhook);

// POST /orders/create-payment-order
orderRoutes.post("/create-payment-order", authMiddleware, createPaymentOrder);

// Also map POST /orders directly to createPaymentOrder for compatibility
orderRoutes.post("/", authMiddleware, createPaymentOrder);

// POST /orders/verify-payment
orderRoutes.post("/verify-payment", authMiddleware, verifyPayment);

// GET /orders - List authenticated customer orders
orderRoutes.get("/", authMiddleware, getUserOrders);

orderRoutes.get("/admin/all", adminMiddleware, listOrders);
orderRoutes.get("/admin/stats", adminMiddleware, getStats);
orderRoutes.patch("/admin/:id/status", adminMiddleware, updateOrderStatus);
orderRoutes.post("/admin/:id/sync-refund", adminMiddleware, syncOrderRefund);

// GET /orders/:id/track - Real-time Shiprocket shipment tracking
orderRoutes.get("/:id/track", authMiddleware, getOrderTracking);

// POST /orders/:id/dispatch-shiprocket - Manual or automated dispatch trigger
orderRoutes.post("/:id/dispatch-shiprocket", adminMiddleware, dispatchOrderToShiprocket);

// GET /orders/:id - Get single order details
orderRoutes.get("/:id", authMiddleware, getOrderById);

export default orderRoutes;
