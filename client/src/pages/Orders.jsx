import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { axiosInstance } from "../axiosCalls/axios";
import {
  Home,
  ChevronRight,
  ShoppingBag,
  Package,
  ClipboardList,
  ArrowRight,
  RefreshCw,
  Truck,
} from "lucide-react";

const STATUS_CONFIG = {
  PLACED: { label: "Order Placed", color: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  CONFIRMED: { label: "Confirmed", color: "bg-blue-100 text-blue-800 border-blue-200" },
  PROCESSING: { label: "Processing", color: "bg-amber-100 text-amber-800 border-amber-200" },
  SHIPPED: { label: "Shipped", color: "bg-purple-100 text-purple-800 border-purple-200" },
  DELIVERED: { label: "Delivered", color: "bg-teal-100 text-teal-800 border-teal-200" },
  PENDING_PAYMENT: { label: "Pending Payment", color: "bg-orange-100 text-orange-800 border-orange-200" },
  CANCELLED: { label: "Cancelled", color: "bg-red-100 text-red-800 border-red-200" },
};

const Orders = () => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchOrders = async () => {
    try {
      setLoading(true);
      setError("");
      const response = await axiosInstance.get("/orders");
      if (response.data.success) {
        setOrders(response.data.orders || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchOrders(); }, []);

  // Loading
  if (loading) {
    return (
      <div className="min-h-[60vh] bg-[#F8F1E2] flex flex-col items-center justify-center">
        <div className="w-10 h-10 border-4 border-[#173B24] border-t-[#F3C43D] rounded-full animate-spin"></div>
        <p className="mt-4 font-serif text-base text-[#173B24] font-medium">Loading your orders...</p>
      </div>
    );
  }

  // Error
  if (error) {
    return (
      <div className="min-h-[60vh] bg-[#F8F1E2] flex items-center justify-center px-4">
        <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] p-10 max-w-md w-full text-center shadow-xs">
          <p className="text-base font-semibold text-red-600">{error}</p>
          <button
            onClick={fetchOrders}
            className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 bg-[#173B24] text-[#F3C43D] font-bold text-xs rounded-xl hover:bg-[#112d1b] transition"
          >
            <RefreshCw size={14} />
            <span>Try Again</span>
          </button>
        </div>
      </div>
    );
  }

  // Empty
  if (orders.length === 0) {
    return (
      <div className="min-h-[70vh] bg-[#F8F1E2] flex items-center justify-center px-4">
        <div className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] p-14 text-center max-w-md w-full shadow-xs">
          <div className="w-20 h-20 rounded-full bg-[#F8F1E2] border-2 border-[#E7E0D2] flex items-center justify-center mx-auto mb-5 text-[#737D8C]">
            <ClipboardList size={34} />
          </div>
          <h2 className="font-serif text-xl font-bold text-[#173B24]">No Orders Yet</h2>
          <p className="text-xs text-[#737D8C] mt-2 max-w-xs mx-auto leading-relaxed">
            You haven't placed any orders. Start shopping and enjoy authentic Sahu Ji Papad delivered to your door.
          </p>
          <Link
            to="/products"
            className="mt-7 inline-flex items-center gap-2 px-6 py-3 bg-[#173B24] text-[#F3C43D] font-bold text-xs rounded-xl hover:bg-[#112d1b] transition shadow-xs"
          >
            <ShoppingBag size={14} />
            <span>Start Shopping</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#F8F1E2] min-h-screen text-[#202820]">

      {/* Page Header */}
      <div className="bg-[#FFFCF5] border-b border-[#E7E0D2] py-8 sm:py-10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">

          <nav className="flex items-center gap-2 text-xs text-[#737D8C] mb-4">
            <Link to="/home" className="flex items-center gap-1 hover:text-[#173B24] transition">
              <Home size={13} /><span>Home</span>
            </Link>
            <ChevronRight size={13} className="text-[#E7E0D2]" />
            <span className="text-[#173B24] font-semibold">My Orders</span>
          </nav>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#173B24]">My Orders</h1>
              <p className="text-xs sm:text-sm text-[#737D8C] mt-1.5">
                {orders.length} {orders.length === 1 ? "order" : "orders"} placed
              </p>
            </div>
            <Link
              to="/products"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#173B24] hover:text-[#C29013] transition"
            >
              <ShoppingBag size={13} />
              <span>Shop More</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Orders List */}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-5">
        {orders.map((order) => {
          const statusCfg = STATUS_CONFIG[order.status] || {
            label: order.status,
            color: "bg-gray-100 text-gray-700 border-gray-200",
          };
          const formattedDate = new Date(order.createdAt).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "long",
            year: "numeric",
          });

          return (
            <div
              key={order._id}
              className="bg-[#FFFCF5] rounded-2xl border border-[#E7E0D2] shadow-xs hover:shadow-md transition-all duration-200 overflow-hidden"
            >
              {/* Order Header */}
              <div className="px-5 sm:px-6 py-4 border-b border-[#E7E0D2] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-0.5">
                    <Package size={14} className="text-[#C29013]" />
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#737D8C]">Order Reference</span>
                  </div>
                  <p className="font-mono text-xs font-bold text-[#173B24] truncate max-w-[220px] sm:max-w-none">
                    #{order._id}
                  </p>
                  <p className="text-[11px] text-[#737D8C] mt-0.5">{formattedDate}</p>

                  {order.shiprocket?.awbCode && (
                    <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F8F1E2] border border-[#E7E0D2] text-[10px] text-[#173B24]">
                      <Truck size={11} className="text-[#C29013]" />
                      <span className="font-semibold">{order.shiprocket.courierName || "Shiprocket Express"}</span>
                      <span className="text-[#737D8C]">·</span>
                      <span className="font-mono font-bold">{order.shiprocket.awbCode}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <span className={`text-[11px] font-bold px-3 py-1.5 rounded-full border ${statusCfg.color}`}>
                    {order.reservationStatus === "RELEASED" && order.status === "PENDING_PAYMENT"
                      ? "Checkout expired" : statusCfg.label}
                  </span>
                  {order.shiprocket?.status && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      {order.shiprocket.status}
                    </span>
                  )}
                </div>
              </div>

              {/* Items */}
              <div className="px-5 sm:px-6 py-4 border-b border-[#E7E0D2]">
                <div className="space-y-2.5">
                  {order.items?.map((item, idx) => (
                    <div key={item._id || idx} className="flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        {item.image && (
                          <div className="w-10 h-10 rounded-lg bg-[#F8F1E2] border border-[#E7E0D2] overflow-hidden shrink-0">
                            <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                          </div>
                        )}
                        <span className="font-medium text-[#202820] truncate">
                          {item.name}
                          <span className="text-[#737D8C] font-normal ml-1">× {item.quantity}</span>
                        </span>
                      </div>
                      <span className="font-semibold text-[#173B24] shrink-0">
                        ₹{((item.price || 0) * item.quantity).toLocaleString("en-IN")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Footer: Total + Action */}
              <div className="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] uppercase tracking-widest text-[#737D8C] font-bold block">Total Amount</span>
                  <span className="text-xl font-extrabold text-[#173B24]">
                    ₹{(order.totalAmount || 0).toLocaleString("en-IN")}
                  </span>
                </div>
                <button
                  onClick={() => navigate(`/orders/${order._id}`)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#173B24] hover:bg-[#112d1b] text-white text-xs font-bold rounded-xl transition shadow-xs"
                >
                  <span>View Details</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default Orders;
