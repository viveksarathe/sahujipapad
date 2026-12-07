import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { axiosInstance } from "../../axiosCalls/axios";
import Modal from "./Modal";
import { button, cell, date, errorMessage, input, label, money, orderStatuses, primary } from "./shared";

function OrderDetails({ order, onClose, onChange }) {
  const [status, setStatus] = useState(order.status);
  const [notes, setNotes] = useState(order.courierNotes ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const address = order.shippingAddress ?? {};
  const shipment = order.shiprocket;
  const simulated = shipment?.simulated || shipment?.awbCode?.startsWith("SR-AWB-DEL-");
  const fullRefund = order.refundedAmount >= order.totalAmount;
  const canDispatch = (!shipment?.orderId || simulated) && order.paymentStatus === "PAID" &&
    order.paymentMode === "live" && order.paymentVerifiedAt && !order.fulfillmentHold && !fullRefund &&
    ["PLACED", "CONFIRMED", "PROCESSING"].includes(order.status);

  async function save(action) {
    setError("");
    setBusy(true);
    try {
      const response = action === "dispatch"
        ? await axiosInstance.post(`/orders/${order._id}/dispatch-shiprocket`)
        : action === "refund"
          ? await axiosInstance.post(`/orders/admin/${order._id}/sync-refund`)
          : await axiosInstance.patch(`/orders/admin/${order._id}/status`, { status, courierNotes: notes });
      setStatus(response.data.order.status);
      onChange(response.data.order);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Order details" busy={busy} onClose={onClose}>
      <p className="mb-5 break-all font-mono text-sm">{order._id}</p>
      <div className="grid gap-5 sm:grid-cols-2">
        <section>
          <h3 className="font-semibold">Customer</h3>
          <p>{order.user?.fullName || address.fullName}</p>
          <p>{order.user?.phone || address.phone}</p>
          <p className="break-all">{order.user?.email}</p>
        </section>
        <section>
          <h3 className="font-semibold">Shipping address</h3>
          <p>{address.fullName} · {address.phone}</p>
          <p>{address.addressLine1}</p>
          <p>{address.city}, {address.state} {address.pincode}</p>
        </section>
      </div>
      <section className="my-5 border-y border-stone-200 py-4">
        <h3 className="mb-2 font-semibold">Items</h3>
        <ul className="divide-y divide-stone-200">
          {order.items.map(item => <li key={item._id ?? item.product} className="flex items-center justify-between gap-3 py-2">
            <div className="flex items-center gap-3">
              {item.image && <img src={item.image} alt="" className="size-10 rounded object-cover" />}
              <div>{item.name}<br /><span className="text-sm text-stone-600">
                {item.packSize && `${item.packSize} · `}{item.quantity} × {money(item.price)}
              </span></div>
            </div>
            <span>{money(item.quantity * item.price)}</span>
          </li>)}
        </ul>
        {order.deliveryFee != null && (
          <div className="mt-2 text-right text-sm text-stone-600">
            <p>Item subtotal {money(order.itemSubtotal)}</p>
            <p>Delivery fee {money(order.deliveryFee)}</p>
          </div>
        )}
        <p className="mt-2 text-right font-semibold">Total {money(order.totalAmount)}</p>
      </section>
      <section className="mb-5 text-sm">
        <h3 className="text-base font-semibold">Razorpay payment</h3>
        <p>Status {fullRefund ? "Refunded" : label(order.paymentStatus)}</p>
        {fullRefund && <p>Refund verified in Razorpay · {money(order.refundedAmount)}</p>}
        {order.paymentStatus === "PAID" && !fullRefund && order.razorpayPaymentId && (
          <button type="button" className={button} disabled={busy} onClick={() => save("refund")}>
            Verify refund made in Razorpay
          </button>
        )}
        <p className="break-all">Order ID {order.razorpayOrderId || "Unavailable"}</p>
        <p className="break-all">Payment ID {order.razorpayPaymentId || "Unavailable"}</p>
      </section>
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); save("status"); }}>
        <label className="grid gap-1">Order status
          <select className={input} value={status} onChange={event => setStatus(event.target.value)}>
            {(order.paymentStatus !== "PAID" || !orderStatuses.includes(order.status)) && <option disabled value={order.status}>{label(order.status)}</option>}
            {orderStatuses.filter(value => order.paymentStatus === "PAID" &&
              (value !== "CANCELLED" || fullRefund || order.status === "CANCELLED"))
              .map(value => <option key={value} value={value}>{label(value)}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Tracking or courier notes
          <textarea className={input} value={notes} maxLength={1000} rows="2"
            onChange={event => setNotes(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={primary} type="submit" disabled={busy || order.paymentStatus !== "PAID" || !orderStatuses.includes(status)}>Save status</button>
          {canDispatch && <button className={button} type="button" disabled={busy} onClick={() => save("dispatch")}>Dispatch with Shiprocket</button>}
        </div>
        {order.paymentMode === "test" && <p className="text-sm">Test payment · Dispatch disabled</p>}
        {order.fulfillmentHold && <p className="text-sm text-amber-800" role="alert">{order.fulfillmentHold}. Review before fulfilment.</p>}
        {shipment?.orderId && <p className="text-sm">
          {simulated ? "Simulated Shiprocket order " : "Shiprocket order "}{shipment.orderId}
          {shipment.courierName && ` · ${shipment.courierName}`}
          {shipment.awbCode && ` · AWB ${shipment.awbCode}`}
        </p>}
        {error && <p role="alert" className="text-red-800">{error}</p>}
      </form>
    </Modal>
  );
}

export default function AdminOrders() {
  const [params, setParams] = useSearchParams();
  const search = params.get("search") ?? "";
  const status = params.get("status") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      axiosInstance.get("/orders/admin/all", {
        params: { search, status, page },
        signal: controller.signal
      }).then(({ data }) => setResult(data))
        .catch(error => { if (!controller.signal.aborted) setError(errorMessage(error)); });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [search, status, page, revision]);

  function change(next, replace = false) {
    setError("");
    setResult(null);
    const values = { search, status, page: 1, ...next };
    setParams(Object.fromEntries(Object.entries(values).filter(([, value]) => value)), { replace });
  }

  function update(order) {
    setSelected(previous => ({
      ...order,
      user: order.user?.fullName ? order.user : previous.user
    }));
    setRevision(value => value + 1);
  }

  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">Orders</h1>
      <input className={input + " mb-4 max-w-md"} aria-label="Search orders"
        placeholder="Search by order ID, name, or phone" value={search}
        onChange={event => change({ search: event.target.value }, true)} />
      <div className="mb-4 flex flex-wrap gap-2" aria-label="Filter by order status">
        {["", ...orderStatuses].map(value => <button key={value} type="button" aria-pressed={status === value}
          className={status === value ? primary : button} onClick={() => {
            if (status !== value || page !== 1) change({ status: value });
          }}>{value ? label(value) : "All"}</button>)}
      </div>
      {error && <p role="alert" className="mb-4 text-red-800">{error}</p>}
      {!result && !error && <p role="status">Loading orders…</p>}
      {result && <>
        <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-100"><tr>
              {["Order ID", "Date", "Customer", "Items", "Total", "Payment", "Status"].map(value =>
                <th className={cell} scope="col" key={value}>{value}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-stone-200">
              {result.orders.map(order => <tr key={order._id}>
                <td className={cell}><button type="button" className="font-mono underline" onClick={() => setSelected(order)}>{order._id}</button></td>
                <td className={cell}>{date(order.createdAt)}</td>
                <td className={cell}>{order.user?.fullName || order.shippingAddress?.fullName}<br />{order.user?.phone || order.shippingAddress?.phone}</td>
                <td className={cell}>{order.items.map(item => `${item.quantity} × ${item.name}`).join(", ")}</td>
                <td className={cell}>{money(order.totalAmount)}</td>
                <td className={cell}>{order.refundedAmount >= order.totalAmount ? "Refunded" : label(order.paymentStatus)}</td>
                <td className={cell}>{label(order.status)}</td>
              </tr>)}
              {!result.orders.length && <tr><td className={cell} colSpan="7">No matching orders.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">{result.total} orders · Page {result.page}</p>
          <div className="flex gap-2">
            <button className={button} disabled={page <= 1} onClick={() => change({ page: page - 1 })}>Previous</button>
            <button className={button} disabled={page * result.limit >= result.total}
              onClick={() => change({ page: page + 1 })}>Next</button>
          </div>
        </div>
      </>}
      {selected && <OrderDetails order={selected} onClose={() => setSelected(null)} onChange={update} />}
    </>
  );
}
