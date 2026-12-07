import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import { axiosInstance } from "../axiosCalls/axios";
import {
  selectCartItems,
  selectCartSubtotal,
  selectCartTotalCount,
  fetchCart,
} from "../redux/cartSlice";
import {
  Home,
  ChevronRight,
  MapPin,
  Phone,
  User,
  ShieldCheck,
  Truck,
  PackageOpen,
  ArrowRight,
  Tag,
  CheckCircle2,
  Clock,
  Zap,
  Sparkles,
} from "lucide-react";

import { deliveryPricing } from "../utils/deliveryPricing";

const Checkout = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const cartItems = useSelector(selectCartItems);
  const subtotal = useSelector(selectCartSubtotal);
  const totalCount = useSelector(selectCartTotalCount);

  const { deliveryCharges, total, totalPaise } = deliveryPricing(subtotal);

  const [shippingDetails, setShippingDetails] = useState({
    fullName: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Shiprocket Pincode Serviceability State
  const [deliveryCheck, setDeliveryCheck] = useState({
    loading: false,
    checkedPincode: "",
    serviceable: null,
    couriers: [],
    estimatedDays: "",
    message: ""
  });

  const checkPincode = async (pin) => {
    if (!/^[1-9][0-9]{5}$/.test(pin)) return;
    setDeliveryCheck((prev) => ({ ...prev, loading: true, checkedPincode: pin }));
    try {
      const res = await axiosInstance.get(`/orders/delivery/check-serviceability?pincode=${pin}`);
      if (res.data.success) {
        setDeliveryCheck({
          loading: false,
          checkedPincode: pin,
          serviceable: res.data.serviceable,
          couriers: res.data.couriers || [],
          estimatedDays: res.data.estimatedDays || "2-3 business days",
          message: res.data.message
        });
      }
    } catch (err) {
      setDeliveryCheck({
        loading: false,
        checkedPincode: pin,
        serviceable: false,
        couriers: [],
        estimatedDays: "",
        message: err.response?.data?.message || "Delivery check currently unavailable"
      });
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setShippingDetails((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
    if (formError) setFormError("");

    if (name === "pincode" && value.trim().length === 6) {
      checkPincode(value.trim());
    }
  };

  const validateForm = () => {
    const newErrors = {};
    const { fullName, phone, address, city, state, pincode } = shippingDetails;
    if (!fullName.trim()) newErrors.fullName = "Full name is required.";
    if (!phone.trim()) newErrors.phone = "Phone number is required.";
    else if (!/^[0-9]{10}$/.test(phone.trim())) newErrors.phone = "Enter a valid 10-digit number.";
    if (!address.trim()) newErrors.address = "Address is required.";
    if (!city.trim()) newErrors.city = "City is required.";
    if (!state.trim()) newErrors.state = "State is required.";
    if (!pincode.trim()) newErrors.pincode = "Pincode is required.";
    else if (!/^[0-9]{6}$/.test(pincode.trim())) newErrors.pincode = "Enter a valid 6-digit pincode.";
    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) {
      setFormError("Please correct the errors above before placing your order.");
      return false;
    }
    return true;
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (isSubmitting || !validateForm()) return;
    if (!window.Razorpay) {
      setFormError("Payment checkout could not load. Refresh this page and try again.");
      return;
    }
    setIsSubmitting(true);
    setFormError("");
    try {
      const payload = {
        expectedTotalPaise: totalPaise,
        shippingAddress: {
          fullName: shippingDetails.fullName.trim(),
          phone: shippingDetails.phone.trim(),
          addressLine1: shippingDetails.address.trim(),
          city: shippingDetails.city.trim(),
          state: shippingDetails.state.trim(),
          pincode: shippingDetails.pincode.trim(),
        },
      };
      const response = await axiosInstance.post("/orders/create-payment-order", payload);
      if (response.data.success) {
        const { order, razorpayOrderId, amount, currency, key } = response.data;
        if (amount !== totalPaise) {
          dispatch(fetchCart());
          throw new Error("The payment amount differs from your checkout total. Refresh the page and review your cart.");
        }
        const completeVerification = async (paymentDetails) => {
          try {
            const verifyRes = await axiosInstance.post("/orders/verify-payment", {
              razorpay_order_id: paymentDetails.razorpay_order_id,
              razorpay_payment_id: paymentDetails.razorpay_payment_id,
              razorpay_signature: paymentDetails.razorpay_signature,
              orderId: order._id,
            });
            if (verifyRes.data.success) {
              dispatch(fetchCart());
              navigate(`/order-success/${order._id}`, { replace: true });
            } else {
              navigate(`/orders/${order._id}`, { replace: true });
            }
          } catch {
            navigate(`/orders/${order._id}`, { replace: true });
          } finally {
            setIsSubmitting(false);
          }
        };
        const options = {
          key,
          amount,
          currency: currency || "INR",
          name: "Sahu Ji Papad",
          description: `Order #${order._id.slice(-6)}`,
          order_id: razorpayOrderId,
          ...(order.reservationExpiresAt && {
            timeout: Math.max(1, Math.floor((Date.parse(order.reservationExpiresAt) - Date.now()) / 1000))
          }),
          prefill: { name: shippingDetails.fullName.trim(), contact: shippingDetails.phone.trim() },
          theme: { color: "#173B24" },
          handler: (paymentResponse) => completeVerification(paymentResponse),
          modal: { ondismiss: () => setIsSubmitting(false) },
        };
        const rzp = new window.Razorpay(options);
        rzp.on("payment.failed", () => {
          setFormError("Payment failed. Please try again.");
          setIsSubmitting(false);
        });
        rzp.open();
      }
    } catch (err) {
      if (err.response?.status === 409) dispatch(fetchCart());
      setFormError(err.response?.data?.message || err.message || "Failed to place order. Please try again.");
      setIsSubmitting(false);
    }
  };

  // Empty Cart
  if (cartItems.length === 0) {
    return (
      <div className="min-h-[70vh] bg-[#F8F1E2] flex items-center justify-center px-4">
        <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] p-12 text-center max-w-md w-full shadow-xs">
          <div className="w-16 h-16 rounded-full bg-[#F8F1E2] border-2 border-[#E7E0D2] flex items-center justify-center mx-auto mb-4 text-[#737D8C]">
            <PackageOpen size={30} />
          </div>
          <h2 className="font-serif text-xl font-bold text-[#173B24]">Your cart is empty</h2>
          <p className="text-xs text-[#737D8C] mt-2">Add papad varieties to your cart before checkout.</p>
          <Link to="/products" className="mt-6 inline-flex items-center gap-2 px-6 py-3 bg-[#173B24] text-[#F3C43D] font-bold text-xs rounded-xl hover:bg-[#112d1b] transition">
            Browse Products
          </Link>
        </div>
      </div>
    );
  }

  const inputBase = "w-full px-4 py-3 rounded-xl border text-[#202820] text-sm placeholder-[#B0A99A] bg-[#F8F1E2] focus:outline-none focus:ring-2 focus:ring-[#173B24]/20 transition";
  const inputError = "border-red-400 bg-red-50 focus:border-red-400";
  const inputNormal = "border-[#E7E0D2] focus:border-[#173B24]";

  return (
    <div className="bg-[#F8F1E2] min-h-screen">

      {/* Page Header */}
      <div className="bg-[#FFFCF5] border-b border-[#E7E0D2] py-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <nav className="flex items-center gap-2 text-xs text-[#737D8C] mb-4">
            <Link to="/home" className="flex items-center gap-1 hover:text-[#173B24] transition">
              <Home size={13} /><span>Home</span>
            </Link>
            <ChevronRight size={13} className="text-[#E7E0D2]" />
            <Link to="/cart" className="hover:text-[#173B24] transition">Cart</Link>
            <ChevronRight size={13} className="text-[#E7E0D2]" />
            <span className="text-[#173B24] font-semibold">Checkout</span>
          </nav>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#173B24]">Checkout</h1>
          <p className="text-xs text-[#737D8C] mt-1">{totalCount} {totalCount === 1 ? "item" : "items"} · Secure checkout</p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 items-start">

          {/* LEFT: Shipping Form */}
          <div className="lg:col-span-3">
            <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs overflow-hidden">
              <div className="px-6 py-5 border-b border-[#E7E0D2] flex items-center gap-2">
                <MapPin size={18} className="text-[#C29013]" />
                <h2 className="font-serif text-lg font-bold text-[#173B24]">Delivery Address</h2>
              </div>

              <div className="p-6 sm:p-8">
                {/* Form Error */}
                {formError && (
                  <div className="mb-5 p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium flex items-start gap-2">
                    <span className="mt-0.5">⚠</span>
                    <span>{formError}</span>
                  </div>
                )}

                <form onSubmit={handlePlaceOrder} id="checkout-form" className="space-y-5">

                  {/* Full Name */}
                  <div>
                    <label htmlFor="checkout-fullName" className="flex items-center gap-1.5 text-xs font-semibold text-[#173B24] mb-1.5 uppercase tracking-wider">
                      <User size={12} /> Full Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text" id="checkout-fullName" name="fullName"
                      value={shippingDetails.fullName} onChange={handleInputChange}
                      placeholder="As per ID / delivery slip"
                      className={`${inputBase} ${errors.fullName ? inputError : inputNormal}`}
                    />
                    {errors.fullName && <p className="mt-1.5 text-xs text-red-600 font-medium">{errors.fullName}</p>}
                  </div>

                  {/* Phone */}
                  <div>
                    <label htmlFor="checkout-phone" className="flex items-center gap-1.5 text-xs font-semibold text-[#173B24] mb-1.5 uppercase tracking-wider">
                      <Phone size={12} /> Phone Number <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="tel" id="checkout-phone" name="phone"
                      value={shippingDetails.phone} onChange={handleInputChange}
                      placeholder="10-digit mobile number" maxLength="10"
                      className={`${inputBase} ${errors.phone ? inputError : inputNormal}`}
                    />
                    {errors.phone && <p className="mt-1.5 text-xs text-red-600 font-medium">{errors.phone}</p>}
                  </div>

                  {/* Address */}
                  <div>
                    <label htmlFor="checkout-address" className="flex items-center gap-1.5 text-xs font-semibold text-[#173B24] mb-1.5 uppercase tracking-wider">
                      <MapPin size={12} /> Address Line <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      id="checkout-address" name="address" rows="2"
                      value={shippingDetails.address} onChange={handleInputChange}
                      placeholder="House no., street, locality, landmark..."
                      className={`${inputBase} ${errors.address ? inputError : inputNormal} resize-none`}
                    />
                    {errors.address && <p className="mt-1.5 text-xs text-red-600 font-medium">{errors.address}</p>}
                  </div>

                  {/* City · State · Pincode */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label htmlFor="checkout-city" className="block text-xs font-semibold text-[#173B24] mb-1.5 uppercase tracking-wider">
                        City <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text" id="checkout-city" name="city"
                        value={shippingDetails.city} onChange={handleInputChange}
                        placeholder="City"
                        className={`${inputBase} ${errors.city ? inputError : inputNormal}`}
                      />
                      {errors.city && <p className="mt-1 text-xs text-red-600">{errors.city}</p>}
                    </div>
                    <div>
                      <label htmlFor="checkout-state" className="block text-xs font-semibold text-[#173B24] mb-1.5 uppercase tracking-wider">
                        State <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text" id="checkout-state" name="state"
                        value={shippingDetails.state} onChange={handleInputChange}
                        placeholder="State"
                        className={`${inputBase} ${errors.state ? inputError : inputNormal}`}
                      />
                      {errors.state && <p className="mt-1 text-xs text-red-600">{errors.state}</p>}
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="checkout-pincode" className="block text-xs font-semibold text-[#173B24] uppercase tracking-wider">
                          Pincode <span className="text-red-500">*</span>
                        </label>
                        {shippingDetails.pincode.length === 6 && (
                          <button
                            type="button"
                            onClick={() => checkPincode(shippingDetails.pincode)}
                            className="text-[10px] font-bold text-[#173B24] hover:text-[#C29013] underline"
                          >
                            Recheck Delivery
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type="text" id="checkout-pincode" name="pincode"
                          value={shippingDetails.pincode} onChange={handleInputChange}
                          placeholder="6-digit PIN (e.g. 452001)" maxLength="6"
                          className={`${inputBase} ${errors.pincode ? inputError : inputNormal}`}
                        />
                        {deliveryCheck.loading && (
                          <div className="absolute right-3 top-3.5 flex items-center gap-1.5 text-xs text-[#737D8C]">
                            <div className="w-3.5 h-3.5 border-2 border-[#173B24] border-t-transparent rounded-full animate-spin"></div>
                          </div>
                        )}
                      </div>
                      {errors.pincode && <p className="mt-1 text-xs text-red-600">{errors.pincode}</p>}
                    </div>
                  </div>

                  {/* Shiprocket Delivery Serviceability Banner */}
                  {deliveryCheck.loading && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs flex items-center gap-2 text-amber-900">
                      <Truck size={14} className="text-amber-700 animate-pulse" />
                      <span>Checking Shiprocket delivery network for {shippingDetails.pincode}...</span>
                    </div>
                  )}

                  {!deliveryCheck.loading && deliveryCheck.serviceable === true && (
                    <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                          <CheckCircle2 size={15} className="text-emerald-700 shrink-0" />
                          <span>Shiprocket Express Delivery Available to {deliveryCheck.checkedPincode}</span>
                        </div>
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          {deliveryCheck.estimatedDays}
                        </span>
                      </div>

                      {deliveryCheck.couriers?.length > 0 && (
                        <div className="pt-2 border-t border-emerald-200/60 flex flex-wrap items-center gap-1.5 text-[11px] text-[#202820]">
                          <span className="text-[#737D8C] text-[10px] font-semibold uppercase">Logistics Partners:</span>
                          {deliveryCheck.couriers.slice(0, 3).map((c, i) => (
                            <span key={i} className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-[#E7E0D2] font-medium text-[10px]">
                              {c.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {!deliveryCheck.loading && deliveryCheck.serviceable === false && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs flex items-center gap-2 text-red-800">
                      <span>⚠</span>
                      <span>{deliveryCheck.message || "Delivery not available to this pincode."}</span>
                    </div>
                  )}
                </form>
              </div>
            </div>

            {/* Payment Method Card */}
            <div className="mt-4 bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs p-5 flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-[#F3C43D]/20 border border-[#F3C43D]/40 flex items-center justify-center shrink-0">
                <ShieldCheck size={18} className="text-[#C29013]" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#173B24]">Secure Online Payment</p>
                <p className="text-[11px] text-[#737D8C] mt-0.5">Powered by Razorpay · UPI / Cards / Netbanking accepted</p>
              </div>
            </div>
          </div>

          {/* RIGHT: Order Summary */}
          <div className="lg:col-span-2 sticky top-24">
            <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs overflow-hidden">
              <div className="px-6 py-5 border-b border-[#E7E0D2] flex items-center gap-2">
                <Tag size={16} className="text-[#C29013]" />
                <h2 className="font-serif text-lg font-bold text-[#173B24]">Order Summary</h2>
              </div>

              {/* Items */}
              <div className="p-5 space-y-3 border-b border-[#E7E0D2] max-h-64 overflow-y-auto">
                {cartItems.map((item) => {
                  const product = item.product || {};
                  const lineTotal = (product.price || 0) * item.quantity;
                  return (
                    <div key={product._id || item._id} className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-lg bg-[#F8F1E2] border border-[#E7E0D2] overflow-hidden shrink-0">
                        {product.image && (
                          <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-[#202820] line-clamp-1">{product.name}</p>
                        <p className="text-[11px] text-[#737D8C]">× {item.quantity}</p>
                      </div>
                      <span className="text-xs font-bold text-[#173B24] shrink-0">₹{lineTotal.toLocaleString("en-IN")}</span>
                    </div>
                  );
                })}
              </div>

              {/* Totals */}
              <div className="p-5 space-y-2.5 text-sm">
                <div className="flex justify-between text-[#737D8C]">
                  <span>Subtotal ({totalCount} items)</span>
                  <span className="font-semibold text-[#202820]">₹{subtotal.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between items-center text-[#737D8C]">
                  <div>
                    <span>Delivery</span>
                    <span className="block text-[10px] text-[#737D8C]">Shiprocket Express Logistics</span>
                  </div>
                  <span className={`font-semibold ${deliveryCharges === 0 ? "text-emerald-700" : "text-[#202820]"}`}>
                    {deliveryCharges === 0 ? "FREE" : `₹${deliveryCharges}`}
                  </span>
                </div>
                {deliveryCharges === 0 && (
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 font-medium p-2 bg-emerald-50 rounded-lg border border-emerald-200">
                    <CheckCircle2 size={12} /><span>Free shipping applied via Shiprocket network</span>
                  </div>
                )}
                <div className="pt-3 border-t border-[#E7E0D2] flex justify-between items-baseline">
                  <span className="font-bold text-[#173B24]">Total Payable</span>
                  <span className="text-2xl font-extrabold text-[#173B24]">₹{total.toLocaleString("en-IN")}</span>
                </div>
              </div>

              {/* Place Order CTA */}
              <div className="px-5 pb-5">
                <button
                  type="submit"
                  form="checkout-form"
                  id="place-order-btn"
                  disabled={isSubmitting}
                  className="w-full py-3.5 bg-[#F3C43D] hover:bg-[#e0b02f] disabled:bg-amber-200 text-[#173B24] font-bold text-sm rounded-xl transition shadow-xs flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-[#173B24] border-t-transparent rounded-full animate-spin"></div>
                      <span>Placing Order...</span>
                    </>
                  ) : (
                    <>
                      <span>Place Order</span>
                      <ArrowRight size={15} />
                    </>
                  )}
                </button>

                <Link to="/cart" className="block text-center text-xs font-semibold text-[#173B24] hover:text-[#C29013] py-3 transition">
                  ← Back to Cart
                </Link>

                {/* Trust badges */}
                <div className="mt-2 pt-4 border-t border-[#E7E0D2] space-y-2">
                  <div className="flex items-center gap-2 text-[11px] text-[#737D8C]">
                    <ShieldCheck size={13} className="text-[#173B24] shrink-0" />
                    <span>100% Secure & Encrypted Payment</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#737D8C]">
                    <Truck size={13} className="text-[#173B24] shrink-0" />
                    <span>Safe corrugated packaging, zero breakage</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};

export default Checkout;
