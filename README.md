# Sahuji Papad

Sahuji Papad is a full-stack storefront for buying papad online. Customers browse products, manage a cart, check out through Razorpay, and track orders. Administrators manage products and review orders from a role-protected dashboard.

**Stack:** React and Vite, Node.js and Express, MongoDB, Razorpay, Cloudinary, and Shiprocket.

## Live storefront

Visit [sahujipapad.com](https://sahujipapad.com) to browse the deployed storefront.

## Try the app locally

Use Node.js 22.12 or later, npm, and a MongoDB replica set or Atlas cluster. Checkout finalization uses MongoDB transactions.

```bash
git clone https://github.com/KillerMeritus/sahujipapad.git
cd sahujipapad
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Set `dbUrl`, `jwt_secret`, and the Razorpay Test Mode credentials in `server/.env`. Set `VITE_RAZORPAY_KEY_ID` to the matching test key ID in `client/.env`. Keep `VITE_API_URL` pointed at `http://localhost:1001/` and `CLIENT_URL` at `http://localhost:5173`. Configure Cloudinary for product image uploads and Shiprocket if you are testing shipping integration.

Start the API and client in separate terminals from the repository root.

```bash
cd server
npm install
npm run dev
```

```bash
cd client
npm install
npm run dev
```

Open [the local storefront](http://localhost:5173). To try the admin dashboard, register a test account and run `node scripts/make-admin.js <email>` from `server`, then sign in again. For webhook testing, use a publicly reachable HTTPS endpoint for the backend and configure a separate `RAZORPAY_WEBHOOK_SECRET` for the `payment.captured` event at `/orders/razorpay/webhook`.

## How checkout confirms payment

1. The server calculates the payable total, including delivery, and stores the Razorpay order ID.
2. The checkout callback is checked against that stored order. The server confirms capture, amount, and currency with Razorpay.
3. A signed `payment.captured` webhook can complete the same order if the browser closes. The callback and webhook share the same finalization logic.
4. A MongoDB transaction updates the order, stock, and purchased cart lines together. Retried confirmations avoid applying stock changes twice.

See [payment verification and webhook recovery](https://github.com/KillerMeritus/sahujipapad/pull/2) and [delivery fees in checkout](https://github.com/KillerMeritus/sahujipapad/pull/3) for implementation details and verification notes.

## Payment regression tests

From `server`, run `npm ci` and `npm test`. The suite uses a temporary local MongoDB replica set and mocked Razorpay responses. The first run may download a MongoDB binary. No Razorpay account or database credentials are needed.

It verifies that a signed capture completes an order without a browser callback, replay leaves inventory and the cart unchanged, and a captured payment with the wrong amount or currency leaves the order pending. These checks run on pull requests that touch the server.
