import { pathToFileURL } from 'node:url';
import express from 'express';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

import cookieParser from "cookie-parser";
import cors from "cors";
import customerRoutes from './routes/customer.routes.js';
import productsRoutes from './routes/products.routes.js';
import wishlistRoutes from './routes/wishlist.routes.js';
import cartRoutes from './routes/cart.routes.js';
import { handleRazorpayWebhook } from "./controllers/payment.controllers.js";
import orderRoutes from './routes/order.routes.js';

const app = express();

// Trust reverse proxy (essential for Render/HTTPS cookies)
app.set("trust proxy", 1);

const defaultOrigins = [
    "http://localhost:5173",
    "http://localhost:3000",
    "https://sahujipapad.com",
    "https://www.sahujipapad.com"
];

const envOrigins = process.env.CLIENT_URL
    ? process.env.CLIENT_URL.split(',').map(url => url.trim().replace(/\/$/, ""))
    : [];

const allowedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins]));

const isAllowedOrigin = (origin) => {
    if (!origin) return true; // Allow requests with no origin (mobile, Postman, server webhooks like Shiprocket)
    if (allowedOrigins.includes(origin)) return true;
    if (origin.endsWith(".vercel.app")) return true;
    if (origin === "https://sahujipapad.com" || origin === "https://www.sahujipapad.com" || origin.endsWith(".sahujipapad.com")) return true;
    return false;
};

app.use(cors({
    origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
            callback(null, true);
        } else {
            console.warn(`[CORS] Blocked request from origin: ${origin}`);
            callback(null, false);
        }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Cookie"],
    exposedHeaders: ["Set-Cookie"]
}));

app.post("/orders/razorpay/webhook",
    express.raw({ type: "application/json" }), handleRazorpayWebhook);
app.use(express.json());
app.use(cookieParser());

const port = process.env.PORT || 1001;

app.get('/',(req,res)=>{
    res.send("server is ok")
})

app.use('/customers',customerRoutes)
app.use('/products',productsRoutes)
app.use('/wishlist',wishlistRoutes)
app.use('/cart',cartRoutes)
app.use('/orders',orderRoutes)



export default app;

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    mongoose.connect(process.env.dbUrl).then(()=>{
        console.log("db connected")
    }).catch((error)=>{
        console.log(error)
    })

    app.listen(port,()=>{
        console.log("app woking")
    })
}
