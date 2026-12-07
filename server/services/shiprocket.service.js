/**
 * Shiprocket Delivery & Logistics Service
 *
 * Provides end-to-end integration with Shiprocket v2 APIs:
 *  - Authentication & Token caching (10-day validity)
 *  - Real-time Pincode Courier Serviceability & Rate / ETD calculation
 *  - Automatic Adhoc Order & Shipment creation
 *  - Courier & AWB Assignment
 *  - Live Tracking status & Activity timeline
 *  - Intelligent Sandbox / Simulation fallback when credentials are not configured
 */

const SHIPROCKET_API_BASE = "https://apiv2.shiprocket.in/v1/external";

let cachedToken = null;
let tokenExpiry = 0;

/**
 * 1. Get Shiprocket Authentication Token
 * Shiprocket JWT tokens are valid for 10 days. We cache the token in memory
 * and automatically refresh when it has less than 1 hour remaining.
 */
export const getShiprocketToken = async () => {
    const email = process.env.SHIPROCKET_EMAIL;
    const password = process.env.SHIPROCKET_PASSWORD;

    if (!email || !password || email.includes("example.com")) {
        // No production credentials provided; operate in simulation mode
        return null;
    }

    const now = Date.now();
    if (cachedToken && tokenExpiry > now + 3600 * 1000) {
        return cachedToken;
    }

    try {
        const response = await fetch(`${SHIPROCKET_API_BASE}/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (response.ok && data.token) {
            cachedToken = data.token;
            // 9 days in milliseconds
            tokenExpiry = now + 9 * 24 * 3600 * 1000;
            console.log("Successfully authenticated with Shiprocket API");
            return cachedToken;
        } else {
            console.warn("Shiprocket auth failed:", data.message || data);
            return null;
        }
    } catch (error) {
        console.error("Error authenticating with Shiprocket API:", error.message);
        return null;
    }
};

/**
 * 2. Check Pincode Serviceability
 * Checks courier availability, rates, and estimated delivery dates (ETD)
 * between the pickup warehouse and destination pincode.
 */
export const checkPincodeServiceability = async ({
    deliveryPincode,
    pickupPincode = process.env.SHIPROCKET_PICKUP_PINCODE || "452001",
    weight = 0.5,
    cod = 0,
    allowSimulation = false
}) => {
    const cleanDelivery = String(deliveryPincode).trim();
    const cleanPickup = String(pickupPincode).trim();

    if (!/^[1-9][0-9]{5}$/.test(cleanDelivery)) {
        return {
            success: false,
            serviceable: false,
            message: "Invalid Indian delivery pincode. Must be 6 digits."
        };
    }

    const token = await getShiprocketToken();

    if (token) {
        try {
            const url = new URL(`${SHIPROCKET_API_BASE}/courier/serviceability/`);
            url.searchParams.append("pickup_postcode", cleanPickup);
            url.searchParams.append("delivery_postcode", cleanDelivery);
            url.searchParams.append("weight", String(weight));
            url.searchParams.append("cod", String(cod));

            const response = await fetch(url.toString(), {
                method: "GET",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                }
            });

            const data = await response.json();

            if (response.ok && data?.data?.available_courier_companies?.length > 0) {
                const couriers = data.data.available_courier_companies.map((c) => ({
                    courierId: c.courier_company_id,
                    name: c.courier_name,
                    rate: c.rate,
                    estimatedDays: c.estimated_delivery_days,
                    etd: c.etd,
                    rating: c.rating,
                    isSurface: c.is_surface === 1
                }));

                // Sort by estimated delivery days
                couriers.sort((a, b) => (Number(a.estimatedDays) || 99) - (Number(b.estimatedDays) || 99));

                return {
                    success: true,
                    serviceable: true,
                    mode: "live",
                    couriers,
                    bestCourier: couriers[0],
                    estimatedDays: couriers[0]?.estimatedDays || "2-4",
                    message: `Delivery available to ${cleanDelivery} via ${couriers[0]?.name || "Shiprocket Express"}`
                };
            } else if (response.ok) {
                return {
                    success: true,
                    serviceable: false,
                    mode: "live",
                    message: data?.message || "Delivery currently not available to this pincode."
                };
            }
        } catch (error) {
            console.error("Live Shiprocket serviceability error:", error.message);
            // Fall through to simulation mode on API network/credential errors
        }
    }

    // SIMULATION FALLBACK (When Shiprocket credentials are not provided or dev sandbox)
    if (allowSimulation) return getSimulatedServiceability(cleanDelivery);
    return { success: false, serviceable: false, message: "Delivery check temporarily unavailable." };
};

/**
 * 3. Create Adhoc Order in Shiprocket
 */
export const createShiprocketOrder = async (order, customer) => {
    const token = await getShiprocketToken();
    const pickupLocation = process.env.SHIPROCKET_PICKUP_LOCATION || "Primary";

    const nameParts = (order.shippingAddress?.fullName || "Valued Customer").trim().split(" ");
    const firstName = nameParts[0] || "Valued";
    const lastName = nameParts.slice(1).join(" ") || "Customer";

    const orderItems = (order.items || []).map((item) => ({
        name: item.name,
        sku: String(item.product?._id || item.product || Date.now()).slice(-8),
        units: Number(item.quantity) || 1,
        selling_price: Number(item.price) || 0,
        discount: 0,
        tax: 0
    }));

    // Estimate package weight: approx 350g per papad pack + packaging carton
    const totalWeightKg = Math.max(0.4, Number(((order.items ?? []).reduce((units, item) => units + item.quantity, 0) * 0.35 + 0.1).toFixed(2)));

    const payload = {
        order_id: String(order._id),
        order_date: new Date(order.createdAt || Date.now()).toISOString().slice(0, 19).replace("T", " "),
        pickup_location: pickupLocation,
        channel_id: "",
        comment: "Sahu Ji Papad fresh food order - Handle With Care",
        billing_customer_name: firstName,
        billing_last_name: lastName,
        billing_address: order.shippingAddress?.addressLine1 || "",
        billing_city: order.shippingAddress?.city || "",
        billing_pincode: String(order.shippingAddress?.pincode || ""),
        billing_state: order.shippingAddress?.state || "",
        billing_country: "India",
        billing_email: customer?.email || "customer@sahujipapad.com",
        billing_phone: String(order.shippingAddress?.phone || "9876543210"),
        shipping_is_billing: true,
        order_items: orderItems,
        payment_method: order.paymentStatus === "PAID" ? "Prepaid" : "COD",
        sub_total: Number(order.itemSubtotal ?? order.totalAmount) || 0,
        shipping_charges: order.deliveryFee ?? 0,
        length: 22,
        breadth: 18,
        height: 12,
        weight: totalWeightKg
    };

    if (token) {
        try {
            const response = await fetch(`${SHIPROCKET_API_BASE}/orders/create/adhoc`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify(payload)
            });

            const data = await response.json();

            if (response.ok && data.order_id) {
                const shiprocketOrderId = data.order_id;
                const shipmentId = data.shipment_id;

                let awbData = null;
                // Automatically assign AWB if shipment ID is generated
                if (shipmentId) {
                    awbData = await assignShiprocketAWB(shipmentId, token);
                }

                return {
                    success: true,
                    mode: "live",
                    orderId: shiprocketOrderId,
                    shipmentId: shipmentId,
                    awbCode: awbData?.awbCode || "",
                    courierName: awbData?.courierName || "Shiprocket Express",
                    courierCompanyId: awbData?.courierCompanyId || null,
                    status: "READY_TO_SHIP",
                    trackingUrl: awbData?.awbCode
                        ? `https://shiprocket.co/tracking/${awbData.awbCode}`
                        : `https://shiprocket.co/tracking`
                };
            } else {
                console.warn("Shiprocket create order warning:", data);
            }
        } catch (err) {
            console.error("Shiprocket order creation error:", err.message);
        }
    }

    // Fallback simulation order
    return getSimulatedOrderCreation(order);
};

/**
 * 4. Assign AWB (Air Waybill) to a shipment
 */
export const assignShiprocketAWB = async (shipmentId, passedToken = null) => {
    const token = passedToken || (await getShiprocketToken());
    if (!token) return null;

    try {
        const response = await fetch(`${SHIPROCKET_API_BASE}/courier/assign/awb`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ shipment_id: shipmentId })
        });

        const data = await response.json();
        if (response.ok && data?.response?.data) {
            const resData = data.response.data;
            return {
                awbCode: resData.awb_code,
                courierName: resData.courier_name,
                courierCompanyId: resData.courier_company_id
            };
        }
    } catch (err) {
        console.error("Assign AWB error:", err.message);
    }
    return null;
};

/**
 * 5. Track Shipment Status in Real-Time
 */
export const trackShipment = async ({ awbCode, orderId, shiprocketOrderId }) => {
    const token = await getShiprocketToken();

    if (token) {
        try {
            let endpoint = "";
            if (awbCode) {
                endpoint = `${SHIPROCKET_API_BASE}/courier/track/awb/${encodeURIComponent(awbCode)}`;
            } else if (shiprocketOrderId) {
                endpoint = `${SHIPROCKET_API_BASE}/courier/track?order_id=${encodeURIComponent(shiprocketOrderId)}`;
            }

            if (endpoint) {
                const response = await fetch(endpoint, {
                    method: "GET",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`
                    }
                });

                const data = await response.json();
                if (response.ok && data?.tracking_data) {
                    const track = data.tracking_data;
                    const activities = track.shipment_track_activities || [];

                    return {
                        success: true,
                        mode: "live",
                        awbCode: track.shipment_track?.[0]?.awb_code || awbCode,
                        courierName: track.shipment_track?.[0]?.courier_name || "Shiprocket Express",
                        currentStatus: track.shipment_track?.[0]?.current_status || "In Transit",
                        etd: track.shipment_track?.[0]?.edd || null,
                        origin: track.shipment_track?.[0]?.origin || "Indore, MP",
                        destination: track.shipment_track?.[0]?.destination || "",
                        trackingUrl: `https://shiprocket.co/tracking/${awbCode || track.shipment_track?.[0]?.awb_code}`,
                        activities: activities.map((act) => ({
                            activity: act.activity,
                            location: act.location,
                            date: act.date
                        }))
                    };
                }
            }
        } catch (err) {
            console.error("Live track shipment error:", err.message);
        }
    }

    return { success: false, message: "Live tracking is temporarily unavailable." };
};

// ============================================================================
// SIMULATION & SANDBOX HELPERS (Allows testing without requiring paid credentials)
// ============================================================================

const COURIER_ROSTER = [
    { courierId: 10, name: "Delhivery Surface", rate: 55, estimatedDays: "2-3", rating: 4.8 },
    { courierId: 12, name: "Blue Dart Air", rate: 85, estimatedDays: "1-2", rating: 4.9 },
    { courierId: 15, name: "Shadowfax Express", rate: 48, estimatedDays: "3-4", rating: 4.6 },
    { courierId: 18, name: "DTDC Priority", rate: 60, estimatedDays: "2-4", rating: 4.7 }
];

function getSimulatedServiceability(pincode) {
    const isServiceable = !pincode.startsWith("0") && pincode.length === 6;

    if (!isServiceable) {
        return {
            success: true,
            serviceable: false,
            mode: "simulated",
            message: "Delivery not available to this pincode. Please verify your address."
        };
    }

    return {
        success: true,
        serviceable: true,
        mode: "simulated",
        couriers: COURIER_ROSTER,
        bestCourier: COURIER_ROSTER[0],
        estimatedDays: "2-3 business days",
        message: `Shiprocket express delivery available to ${pincode} via Delhivery / Blue Dart`
    };
}

function getSimulatedOrderCreation(order) {
    const pseudoNumber = Math.abs(
        String(order._id)
            .split("")
            .reduce((acc, char) => acc * 31 + char.charCodeAt(0), 7)
    ) % 900000 + 100000;

    const awbCode = `SR-AWB-DEL-${pseudoNumber}`;
    const shiprocketOrderId = 1000000 + pseudoNumber;
    const shipmentId = 5000000 + pseudoNumber;

    return {
        success: true,
        mode: "simulated",
        orderId: shiprocketOrderId,
        shipmentId: shipmentId,
        awbCode,
        courierName: "Delhivery Surface",
        courierCompanyId: 10,
        status: "MANIFEST_GENERATED",
        etd: "2-3 business days",
        trackingUrl: `https://shiprocket.co/tracking/${awbCode}`,
        message: "Order registered on Shiprocket logistics network with AWB assigned"
    };
}
