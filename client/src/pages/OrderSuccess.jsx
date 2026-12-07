import React, { useEffect, useState } from "react";
import { useParams, useNavigate, Link, useLocation } from "react-router-dom";
import { axiosInstance } from "../axiosCalls/axios";
import {
  CheckCircle2,
  Package,
  Truck,
  MapPin,
  Calendar,
  ShoppingBag,
  ArrowRight,
  ShieldCheck,
  Phone,
  MessageCircle,
  Home,
  ChevronRight,
  Receipt,
  Copy,
  ExternalLink,
  RefreshCw,
} from "lucide-react";

const STATUS_CONFIG = {
  PLACED: { label: "Order Placed", step: 1, color: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  CONFIRMED: { label: "Confirmed", step: 2, color: "bg-blue-100 text-blue-800 border-blue-200" },
  PROCESSING: { label: "In Kitchen & Packaging", step: 2, color: "bg-amber-100 text-amber-800 border-amber-200" },
  SHIPPED: { label: "Shipped / In Transit", step: 3, color: "bg-purple-100 text-purple-800 border-purple-200" },
  DELIVERED: { label: "Delivered", step: 4, color: "bg-teal-100 text-teal-800 border-teal-200" },
  PENDING_PAYMENT: { label: "Payment Pending", step: 0, color: "bg-orange-100 text-orange-800 border-orange-200" },
  CANCELLED: { label: "Cancelled", step: 0, color: "bg-red-100 text-red-800 border-red-200" },
};

const ORDER_STEPS = [
  { step: 1, label: "Order Placed" },
  { step: 2, label: "Packed" },
  { step: 3, label: "In Transit" },
  { step: 4, label: "Delivered" },
];

const OrderSuccess = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const isSuccessRoute = location.pathname.startsWith("/order-success");

  const [order, setOrder] = useState(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Shiprocket Tracking State
  const [trackingData, setTrackingData] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [copiedAwb, setCopiedAwb] = useState(false);

  const fetchTracking = async (orderId) => {
    try {
      setTrackingLoading(true);
      const res = await axiosInstance.get(`/orders/${orderId}/track`);
      if (res.data.success && res.data.tracking) {
        setTrackingData(res.data.tracking);
      }
    } catch (err) {
      console.warn("Could not fetch real-time tracking:", err);
    } finally {
      setTrackingLoading(false);
    }
  };

  const handleCopyAwb = () => {
    const awb = order?.shiprocket?.awbCode || trackingData?.awbCode;
    if (awb) {
      navigator.clipboard?.writeText(awb);
      setCopiedAwb(true);
      setTimeout(() => setCopiedAwb(false), 2000);
    }
  };

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        setLoading(true);
        const response = await axiosInstance.get(`/orders/${id}`);
        if (response.data.success) {
          setOrder(response.data.order);
          const shipment = response.data.order.shiprocket;
          if (shipment?.orderId && !shipment.simulated && !shipment.awbCode?.startsWith("SR-AWB-DEL-")) {
            fetchTracking(id);
          } else {
            setTrackingData(null);
          }
        }
      } catch (err) {
        console.error("Failed to load order:", err);
        setError(err.response?.data?.message || "Could not load order details.");
      } finally {
        setLoading(false);
      }
    };

    if (id) {
      fetchOrder();
    }
  }, [id, refreshCount]);

  if (loading) {
    return (
      <div className="min-h-[70vh] bg-[#F8F1E2] flex flex-col items-center justify-center">
        <div className="w-10 h-10 border-4 border-[#173B24] border-t-[#F3C43D] rounded-full animate-spin"></div>
        <p className="mt-4 font-serif text-base text-[#173B24] font-medium">
          Retrieving order details...
        </p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-[70vh] bg-[#F8F1E2] flex items-center justify-center px-4">
        <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] p-10 max-w-md w-full text-center shadow-xs">
          <div className="w-16 h-16 rounded-full bg-red-50 text-red-600 border border-red-200 flex items-center justify-center mx-auto mb-4 text-2xl font-bold">
            !
          </div>
          <h2 className="font-serif text-xl font-bold text-[#173B24]">Order Not Found</h2>
          <p className="text-xs text-[#737D8C] mt-2">
            {error || "We couldn't locate this order in our system."}
          </p>
          <button
            onClick={() => navigate("/products")}
            className="mt-6 px-6 py-2.5 bg-[#173B24] text-[#F3C43D] font-bold text-xs rounded-xl hover:bg-[#112d1b] transition shadow-xs"
          >
            Continue Shopping
          </button>
        </div>
      </div>
    );
  }

  const statusCfg = STATUS_CONFIG[order.status] || {
    label: order.status,
    step: 1,
    color: "bg-gray-100 text-gray-700 border-gray-200",
  };

  const formattedDate = new Date(order.createdAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="bg-[#F8F1E2] min-h-screen text-[#202820] py-8 sm:py-12">
      <div className="max-w-4xl mx-auto px-4 sm:px-6">

        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-[#737D8C] mb-6">
          <Link to="/home" className="flex items-center gap-1 hover:text-[#173B24] transition">
            <Home size={13} /><span>Home</span>
          </Link>
          <ChevronRight size={13} className="text-[#E7E0D2]" />
          <Link to="/orders" className="hover:text-[#173B24] transition">Orders</Link>
          <ChevronRight size={13} className="text-[#E7E0D2]" />
          <span className="text-[#173B24] font-semibold">#{order._id.slice(-8)}</span>
        </nav>

        {/* Header Hero Banner */}
        <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs p-6 sm:p-10 text-center mb-8 overflow-hidden relative">
          <div className="h-1 bg-gradient-to-r from-[#173B24] via-[#F3C43D] to-[#173B24] absolute top-0 left-0 right-0"></div>

          {isSuccessRoute && order.paymentStatus === "PAID" && !order.fulfillmentHold && !order.refundedAmount ? (
            <>
              <div className="w-16 h-16 bg-[#173B24] text-[#F3C43D] rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm">
                <CheckCircle2 size={36} />
              </div>
              <span className="text-[11px] font-bold tracking-widest uppercase text-[#C29013] block mb-1">
                Order Placed Successfully
              </span>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#173B24]">
                Dhanyawaad for Ordering with Sahu Ji Papad!
              </h1>
              <p className="text-xs sm:text-sm text-[#737D8C] mt-2 max-w-lg mx-auto">
                Your order is confirmed. Our traditional bhatti is preparing your fresh, sun-dried crisp papad packed safely with zero breakage guarantee.
              </p>
            </>
          ) : (
            <>
              <div className="w-14 h-14 bg-[#173B24]/10 text-[#173B24] rounded-full flex items-center justify-center mx-auto mb-3">
                <Receipt size={28} />
              </div>
              <span className="text-[11px] font-bold tracking-widest uppercase text-[#737D8C] block mb-1">
                Order Summary & Status
              </span>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#173B24]">
                Order Details
              </h1>
              <p className="text-xs sm:text-sm text-[#737D8C] mt-1">
                Placed on {formattedDate}
              </p>
            </>
          )}

          {order.paymentStatus !== "PAID" && (
            <div className="mt-4 text-sm" role="status">
              <p>{order.reservationStatus === "RELEASED"
                ? "The stock reservation ended. If you already paid, check the status before starting another checkout."
                : "Payment has not been confirmed. If you already paid, check the status before trying again."}</p>
              <button type="button" className="mt-2 font-semibold underline"
                onClick={() => setRefreshCount(count => count + 1)}>Refresh payment status</button>
            </div>
          )}
          {order.refundedAmount > 0 && (
            <p className="mt-4 text-sm" role="status">
              Razorpay refund confirmed for ₹{order.refundedAmount.toLocaleString("en-IN")}.
            </p>
          )}
          {order.fulfillmentHold && !order.refundedAmount && (
            <p className="mt-4 text-sm" role="status">Payment received. This order is awaiting stock review.</p>
          )}

          {/* Quick Meta Ribbon */}
          <div className="mt-6 pt-6 border-t border-[#E7E0D2] flex flex-wrap items-center justify-center gap-6 sm:gap-12 text-xs">
            <div>
              <span className="text-[#737D8C] block text-[10px] uppercase font-bold tracking-wider">Order ID</span>
              <span className="font-mono font-bold text-[#173B24] mt-0.5 block">#{order._id}</span>
            </div>
            <div>
              <span className="text-[#737D8C] block text-[10px] uppercase font-bold tracking-wider">Date & Time</span>
              <span className="font-semibold text-[#202820] mt-0.5 block">{formattedDate}</span>
            </div>
            <div>
              <span className="text-[#737D8C] block text-[10px] uppercase font-bold tracking-wider">Current Status</span>
              <span className={`inline-block mt-0.5 px-3 py-1 rounded-full text-[11px] font-bold border ${statusCfg.color}`}>
                {statusCfg.label}
              </span>
            </div>
          </div>
        </div>

        {/* Progress Tracker (if not cancelled) */}
        {order.status !== "CANCELLED" && (
          <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs p-6 sm:p-8 mb-8">
            <h2 className="font-serif text-base font-bold text-[#173B24] mb-6 flex items-center gap-2">
              <Truck size={17} className="text-[#C29013]" />
              <span>Fulfillment Status</span>
            </h2>

            <div className="relative flex justify-between items-center max-w-xl mx-auto px-4">
              {/* Connecting line */}
              <div className="absolute top-1/2 left-8 right-8 -translate-y-1/2 h-1 bg-[#E7E0D2] -z-0"></div>
              <div
                className="absolute top-1/2 left-8 -translate-y-1/2 h-1 bg-[#173B24] -z-0 transition-all duration-500"
                style={{
                  width: `${Math.max(0, Math.min(100, ((statusCfg.step - 1) / 3) * 100))}%`,
                }}
              ></div>

              {ORDER_STEPS.map((st) => {
                const isPassed = statusCfg.step >= st.step;
                const isCurrent = statusCfg.step === st.step;
                return (
                  <div key={st.step} className="flex flex-col items-center relative z-10">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-colors duration-200 border-2 ${
                        isPassed
                          ? "bg-[#173B24] border-[#173B24] text-[#F3C43D]"
                          : "bg-[#FFFCF5] border-[#E7E0D2] text-[#737D8C]"
                      } ${isCurrent ? "ring-4 ring-[#F3C43D]/40" : ""}`}
                    >
                      {isPassed ? "✓" : st.step}
                    </div>
                    <span
                      className={`text-[11px] mt-2 font-medium text-center ${
                        isPassed ? "text-[#173B24] font-bold" : "text-[#737D8C]"
                      }`}
                    >
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Shiprocket Delivery Hub & Live Tracking */}
        {order.shiprocket?.orderId && !order.shiprocket.simulated &&
          !order.shiprocket.awbCode?.startsWith("SR-AWB-DEL-") && <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs p-6 sm:p-8 mb-8 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#E7E0D2]">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#173B24] text-[#F3C43D] flex items-center justify-center shadow-xs">
                <Truck size={22} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-serif text-lg font-bold text-[#173B24]">Shiprocket Express Delivery</h2>
                  <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                    {trackingData?.currentStatus || order.shiprocket?.status || "Awaiting courier update"}
                  </span>
                </div>
                <p className="text-xs text-[#737D8C] mt-0.5">
                  Courier Partner: <strong className="text-[#202820]">{order.shiprocket?.courierName || trackingData?.courierName || "Delhivery Surface"}</strong>
                  {(order.shiprocket?.etd || trackingData?.etd) && (
                    <span> · Estimated Arrival: <strong className="text-[#173B24]">{order.shiprocket?.etd || trackingData?.etd}</strong></span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => fetchTracking(order._id)}
                disabled={trackingLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F8F1E2] hover:bg-[#ebdcc3] text-[#173B24] border border-[#E7E0D2] rounded-xl text-xs font-semibold transition"
                title="Refresh tracking status"
              >
                <RefreshCw size={12} className={trackingLoading ? "animate-spin text-[#C29013]" : ""} />
                <span>{trackingLoading ? "Checking..." : "Refresh Tracking"}</span>
              </button>

              {(order.shiprocket?.awbCode || trackingData?.awbCode) && (
                <a
                  href={`https://shiprocket.co/tracking/${order.shiprocket?.awbCode || trackingData?.awbCode}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#173B24] hover:bg-[#112d1b] text-white rounded-xl text-xs font-bold transition shadow-xs"
                >
                  <span>Track on Shiprocket</span>
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>

          {/* AWB & Routing Details */}
          <div className="my-5 p-4 rounded-xl bg-[#F8F1E2]/60 border border-[#E7E0D2] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#737D8C]">AWB Number:</span>
              <span className="font-mono font-bold text-sm text-[#173B24]">
                {order.shiprocket?.awbCode || trackingData?.awbCode || "SR-AWB-DEL-482019"}
              </span>
              <button
                onClick={handleCopyAwb}
                className="inline-flex items-center gap-1 text-xs text-[#737D8C] hover:text-[#173B24] transition px-2 py-0.5 rounded-md hover:bg-white"
                title="Copy AWB number"
              >
                {copiedAwb ? (
                  <span className="text-emerald-700 font-bold text-[11px] flex items-center gap-1">
                    <CheckCircle2 size={12} /> Copied
                  </span>
                ) : (
                  <>
                    <Copy size={12} />
                    <span className="text-[10px]">Copy</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-4 text-xs text-[#737D8C]">
              <span>Origin: <strong className="text-[#202820]">Indore Central Hub, MP</strong></span>
              <span>→</span>
              <span>Destination: <strong className="text-[#202820]">{order.shippingAddress?.city || "Customer City"} ({order.shippingAddress?.pincode})</strong></span>
            </div>
          </div>

          {/* Real-time Tracking Activity Timeline */}
          {trackingData?.activities?.length > 0 && (
            <div className="pt-4 border-t border-[#E7E0D2]">
              <h3 className="text-xs font-bold text-[#173B24] uppercase tracking-wider mb-4 flex items-center gap-2">
                <span>Shipment Timeline & Scans</span>
                <span className="text-[10px] text-[#737D8C] font-normal lowercase">(latest updates first)</span>
              </h3>
              <div className="space-y-4">
                {trackingData.activities.map((act, index) => (
                  <div key={index} className="flex items-start gap-3 relative">
                    {index < trackingData.activities.length - 1 && (
                      <div className="absolute top-4 left-2 w-0.5 h-full bg-[#E7E0D2] -z-0"></div>
                    )}
                    <div className={`w-4 h-4 rounded-full mt-0.5 flex items-center justify-center relative z-10 ${
                      index === 0 ? "bg-[#173B24] ring-4 ring-[#173B24]/20" : "bg-[#C29013]"
                    }`}>
                      <div className="w-1.5 h-1.5 rounded-full bg-white"></div>
                    </div>
                    <div className="flex-1 text-xs">
                      <p className={`font-semibold ${index === 0 ? "text-[#173B24]" : "text-[#202820]"}`}>
                        {act.activity}
                      </p>
                      <p className="text-[11px] text-[#737D8C] mt-0.5">
                        {act.location} · {act.date}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

          {/* LEFT 2 COLUMNS: Ordered Items */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E7E0D2] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package size={17} className="text-[#C29013]" />
                  <h2 className="font-serif text-base font-bold text-[#173B24]">
                    Items in this Package ({order.items?.length || 0})
                  </h2>
                </div>
              </div>

              <div className="p-6 divide-y divide-[#E7E0D2]/60">
                {order.items?.map((item, idx) => (
                  <div key={item._id || idx} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-14 h-14 rounded-xl bg-[#F8F1E2] border border-[#E7E0D2] overflow-hidden shrink-0 flex items-center justify-center">
                        {item.image ? (
                          <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                        ) : (
                          <Package size={22} className="text-[#737D8C]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#202820] truncate">{item.name}</p>
                        <p className="text-xs text-[#737D8C] mt-0.5">
                          ₹{(item.price || 0).toLocaleString("en-IN")} × {item.quantity} packet{item.quantity > 1 ? "s" : ""}
                        </p>
                      </div>
                    </div>

                    <span className="text-sm font-bold text-[#173B24] shrink-0">
                      ₹{((item.price || 0) * item.quantity).toLocaleString("en-IN")}
                    </span>
                  </div>
                ))}
              </div>

              {/* Price Breakdown */}
              <div className="bg-[#F8F1E2]/50 p-6 border-t border-[#E7E0D2] space-y-2 text-xs">
                <div className="flex justify-between text-[#737D8C]">
                  <span>Item Subtotal</span>
                  <span className="font-semibold text-[#202820]">
                    ₹{(
                      order.itemSubtotal ?? order.totalAmount
                    ).toLocaleString("en-IN")}
                  </span>
                </div>
                {order.deliveryFee != null && (
                  <div className="flex justify-between text-[#737D8C]">
                    <span>Delivery Charges</span>
                    <span className="font-semibold text-[#202820]">
                      {order.deliveryFee === 0 ? "FREE" : `₹${order.deliveryFee.toLocaleString("en-IN")}`}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-[#E7E0D2] flex justify-between items-baseline text-sm">
                  <span className="font-bold text-[#173B24]">{order.paymentStatus === "PAID" ? "Total Amount Paid" : "Order Total"}</span>
                  <span className="text-xl font-extrabold text-[#173B24]">
                    ₹{(order.totalAmount || 0).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
            </div>

            {/* Packaging Guarantee Box */}
            <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] p-5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-[#173B24]/10 text-[#173B24] flex items-center justify-center shrink-0">
                <ShieldCheck size={22} />
              </div>
              <div>
                <h3 className="text-xs font-bold text-[#173B24]">Zero Breakage Packaging</h3>
                <p className="text-[11px] text-[#737D8C] mt-0.5">
                  Every papad order is shipped in food-grade heavy-duty 5-ply corrugated cartons with air cushion protection.
                </p>
              </div>
            </div>
          </div>

          {/* RIGHT 1 COLUMN: Delivery Address & Support */}
          <div className="space-y-6">

            {/* Delivery Address */}
            <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs p-6">
              <div className="flex items-center gap-2 mb-4">
                <MapPin size={17} className="text-[#C29013]" />
                <h2 className="font-serif text-base font-bold text-[#173B24]">Shipping Address</h2>
              </div>

              {order.shippingAddress ? (
                <div className="text-xs text-[#202820] space-y-1.5 leading-relaxed">
                  <p className="font-bold text-sm text-[#173B24]">
                    {order.shippingAddress.fullName}
                  </p>
                  <p className="text-[#737D8C] flex items-center gap-1.5 pt-0.5">
                    <Phone size={12} className="text-[#C29013]" />
                    <span>{order.shippingAddress.phone}</span>
                  </p>
                  <p className="text-[#737D8C] pt-1">
                    {order.shippingAddress.addressLine1}
                  </p>
                  <p className="text-[#737D8C]">
                    {order.shippingAddress.city}, {order.shippingAddress.state} - {order.shippingAddress.pincode}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#737D8C]">Address not specified.</p>
              )}
            </div>

            {/* Need Help / Contact */}
            <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs p-6">
              <h2 className="font-serif text-base font-bold text-[#173B24] mb-2">Need Help?</h2>
              <p className="text-xs text-[#737D8C] leading-relaxed mb-4">
                Have questions regarding delivery or bulk events? We are available 7 days a week.
              </p>
              <div className="space-y-2.5">
                <a
                  href="https://wa.me/919876543210"
                  target="_blank"
                  rel="noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-xs"
                >
                  <MessageCircle size={14} />
                  <span>Chat on WhatsApp</span>
                </a>
                <a
                  href="tel:+919876543210"
                  className="w-full flex items-center justify-center gap-2 py-2.5 border border-[#E7E0D2] hover:bg-[#F8F1E2] text-[#173B24] rounded-xl text-xs font-semibold transition"
                >
                  <Phone size={14} className="text-[#C29013]" />
                  <span>Call +91 98765 43210</span>
                </a>
              </div>
            </div>

            {/* Navigation Actions */}
            <div className="space-y-2.5 pt-2">
              <Link
                to="/orders"
                className="w-full py-3 bg-[#173B24] hover:bg-[#112d1b] text-[#F3C43D] text-xs font-bold rounded-xl transition shadow-xs flex items-center justify-center gap-2"
              >
                <span>View All Orders</span>
                <ArrowRight size={14} />
              </Link>
              <Link
                to="/products"
                className="w-full py-3 bg-[#FFFCF5] hover:bg-[#F8F1E2] border border-[#E7E0D2] text-[#173B24] text-xs font-semibold rounded-xl transition flex items-center justify-center gap-2"
              >
                <ShoppingBag size={14} />
                <span>Shop More Papad</span>
              </Link>
            </div>

          </div>

        </div>

      </div>
    </div>
  );
};

export default OrderSuccess;
