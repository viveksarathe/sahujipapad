import mongoose from "mongoose";

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "customer",
      required: true
    },

    items: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "product",
          required: true
        },
        name: {
          type: String,
          required: true
        },
        price: {
          type: Number,
          required: true
        },
        quantity: {
          type: Number,
          required: true
        },
        cartItem: mongoose.Schema.Types.ObjectId,
        packSize: String,
        image: {
          type: String
        }
      }
    ],

    shippingAddress: {
      fullName: {
        type: String,
        required: true
      },
      phone: {
        type: String,
        required: true
      },
      addressLine1: {
        type: String,
        required: true
      },
      city: {
        type: String,
        required: true
      },
      state: {
        type: String,
        required: true
      },
      pincode: {
        type: String,
        required: true
      }
    },

    itemSubtotal: { type: Number, min: 0 },
    deliveryFee: { type: Number, min: 0 },
    totalAmount: {
      type: Number,
      required: true
    },

    paymentStatus: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED"],
      default: "PENDING"
    },

    status: {
      type: String,
      enum: ["PENDING_PAYMENT", "PLACED", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"],
      default: "PENDING_PAYMENT"
    },

    razorpayOrderId: {
      type: String
    },
    razorpayPaymentId: {
      type: String
    },

    paymentMode: { type: String, enum: ["test", "live"] },
    paymentVerifiedAt: Date,
    fulfillmentHold: String,
    reservationStatus: { type: String, enum: ["HELD", "RELEASED", "CONSUMED"] },
    reservationExpiresAt: Date,
    refundedAmount: Number,
    refundCheckedAt: Date,

    courierNotes: { type: String, maxlength: 1000 },
    dispatchStartedAt: { type: Date, select: false },
    shiprocket: {
      simulated: Boolean,
      orderId: { type: String },
      shipmentId: { type: String },
      awbCode: { type: String },
      courierName: { type: String },
      courierCompanyId: { type: Number },
      status: { type: String },
      trackingUrl: { type: String },
      etd: { type: String }
    }
  },
  { timestamps: true }
);

orderSchema.index({ razorpayOrderId: 1 });
orderSchema.index({ reservationStatus: 1, paymentStatus: 1, reservationExpiresAt: 1 });

const orderModel = mongoose.model("order", orderSchema);

export default orderModel;