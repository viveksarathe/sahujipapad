import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { axiosInstance } from "../../axiosCalls/axios";
import { cell, date, errorMessage, label, money } from "./shared";

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([
      axiosInstance.get("/orders/admin/stats", options),
      axiosInstance.get("/orders/admin/all", { ...options, params: { limit: 5 } })
    ]).then(([stats, recent]) => setData({ stats: stats.data, orders: recent.data.orders }))
      .catch(error => { if (!controller.signal.aborted) setError(errorMessage(error)); });
    return () => controller.abort();
  }, []);

  const cards = data && [
    ["Total revenue", money(data.stats.totalRevenue), "Captured payments less verified refunds"],
    ["Total orders", data.stats.totalOrders, `${data.stats.completedOrders} delivered · ${data.stats.pendingOrders} pending`],
    ["Products in catalogue", data.stats.products],
    ["Low stock alerts", data.stats.lowStockProducts, `${data.stats.lowStockMax} units or fewer`]
  ];

  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">Dashboard</h1>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {!error && !data && <p role="status">Loading dashboard…</p>}
      {data && <>
        <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map(([title, value, detail]) => (
            <div key={title} className="rounded-xl border border-stone-200 bg-white p-5">
              <dt className="text-sm text-stone-600">{title}</dt>
              <dd className="mt-2 text-2xl font-semibold">{value}</dd>
              {detail && <dd className="mt-1 text-sm text-stone-600">{detail}</dd>}
            </div>
          ))}
        </dl>
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Recent orders</h2>
            <Link to="/admin/orders" className="underline">View orders</Link>
          </div>
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-100"><tr>{["Order ID", "Date", "Customer", "Total", "Status"].map(value => <th className={cell} scope="col" key={value}>{value}</th>)}</tr></thead>
              <tbody className="divide-y divide-stone-200">
                {data.orders.map(order => <tr key={order._id}>
                  <td className={cell}><Link className="font-mono underline" to={`/admin/orders?search=${order._id}`}>{order._id}</Link></td>
                  <td className={cell}>{date(order.createdAt)}</td>
                  <td className={cell}>{order.user?.fullName || order.shippingAddress?.fullName}</td>
                  <td className={cell}>{money(order.totalAmount)}</td>
                  <td className={cell}>{label(order.status)}</td>
                </tr>)}
                {!data.orders.length && <tr><td className={cell} colSpan="5">No orders yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </>}
    </>
  );
}
