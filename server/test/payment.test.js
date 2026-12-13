import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";

import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import nock from "nock";

import app from "../index.js";
import Customer from "../model/customer.model.js";
import Order from "../model/order.model.js";
import Product from "../model/product.model.js";

const webhookSecret = "local-test-webhook-key";
let replicaSet;
let server;
let origin;

before(async () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_LocalFixture";
    process.env.RAZORPAY_KEY_SECRET = "local-test-api-key";
    process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;

    let mongoUri = "mongodb://127.0.0.1:27017/sahujipapad_payment_tests?replicaSet=rs0";
    if (process.env.PAYMENT_TEST_USE_CI_MONGO !== "1") {
        replicaSet = await MongoMemoryReplSet.create({
            replSet: { count: 1, args: ["--nounixsocket", "--setParameter", "diagnosticDataCollectionEnabled=false"] }
        });
        mongoUri = replicaSet.getUri();
    }
    await mongoose.connect(mongoUri);
    await Promise.all([Customer.init(), Order.init(), Product.init()]);

    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    origin = `http://127.0.0.1:${server.address().port}`;
    nock.disableNetConnect();
    nock.enableNetConnect("127.0.0.1");
});

after(async () => {
    nock.cleanAll();
    nock.enableNetConnect();
    if (server?.listening) {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
    await mongoose.disconnect();
    await replicaSet?.stop();
});

async function pendingCheckout(id) {
    const product = await Product.create({
        name: "Test papad", description: "Payment fixture", price: 250,
        category: "Papad", image: "test.png", stock: 8
    });
    const customer = await Customer.create({
        fullName: "Test Customer", email: `${id}@example.test`, password: "unused",
        phone: "9000000000", cart: [{ product: product._id, quantity: 3 }]
    });
    const order = await Order.create({
        user: customer._id,
        items: [{
            product: product._id, name: product.name, price: product.price,
            quantity: 2, cartItem: customer.cart[0]._id
        }],
        shippingAddress: {
            fullName: "Test Customer", phone: "9000000000", addressLine1: "Test address",
            city: "Bengaluru", state: "Karnataka", pincode: "560001"
        },
        totalAmount: 500, razorpayOrderId: `order_${id}`, paymentMode: "test"
    });
    const payment = {
        id: `pay_${id}`, order_id: order.razorpayOrderId, status: "captured",
        amount: 50000, currency: "INR"
    };
    return { order, payment, product, customer };
}

function mockGateway(payment) {
    return nock("https://api.razorpay.com")
        .get(`/v1/payments/${payment.id}`)
        .reply(200, payment);
}

async function sendWebhook(payment) {
    const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: payment } } });
    const signature = createHmac("sha256", webhookSecret).update(body).digest("hex");
    const response = await fetch(`${origin}/orders/razorpay/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Razorpay-Signature": signature },
        body
    });
    await response.text();
    return response.status;
}

async function state(fixture) {
    const [order, product, customer] = await Promise.all([
        Order.findById(fixture.order._id),
        Product.findById(fixture.product._id),
        Customer.findById(fixture.customer._id)
    ]);
    return {
        paymentStatus: order.paymentStatus, status: order.status,
        paymentId: order.razorpayPaymentId, verified: order.paymentVerifiedAt instanceof Date,
        stock: product.stock, cartQuantity: customer.cart[0]?.quantity
    };
}

test("a signed capture confirms checkout without a browser callback and replay leaves stock unchanged", async () => {
    const checkout = await pendingCheckout("closed");
    const gateway = mockGateway(checkout.payment);
    assert.equal(await sendWebhook(checkout.payment), 204);
    gateway.done();

    const paid = {
        paymentStatus: "PAID", status: "PLACED", paymentId: checkout.payment.id,
        verified: true, stock: 6, cartQuantity: 1
    };
    assert.deepEqual(await state(checkout), paid);

    // The duplicate must be acknowledged without a second gateway request.
    assert.equal(await sendWebhook(checkout.payment), 204);
    assert.deepEqual(await state(checkout), paid);
});

for (const [field, value] of [["amount", 49999], ["currency", "USD"]]) {
    test(`a captured payment with the wrong ${field} leaves the order and inventory unchanged`, async () => {
        const checkout = await pendingCheckout(field);
        const gateway = mockGateway({ ...checkout.payment, [field]: value });
        assert.equal(await sendWebhook(checkout.payment), 422);
        gateway.done();
        assert.deepEqual(await state(checkout), {
            paymentStatus: "PENDING", status: "PENDING_PAYMENT", paymentId: undefined,
            verified: false, stock: 8, cartQuantity: 3
        });
    });
}
