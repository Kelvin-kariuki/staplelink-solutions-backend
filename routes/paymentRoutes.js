const express = require("express");
const paymentController = require("../controllers/mpesaController");
const authController = require("../controllers/authController");

const router = express.Router();

/**
 * PUBLIC ROUTES (No authentication required)
 * These are webhooks that M-Pesa calls directly
 */

// M-Pesa STK Push callback - called when payment completes/fails
router.post("/stk-callback", paymentController.stkCallback);

/**
 * PROTECTED ROUTES (Authentication required)
 * All routes below require user to be logged in
 */
router.use(authController.protect);

/**
 * USER PAYMENT ROUTES
 * These routes can be accessed by authenticated users
 */

// Initiate a new STK Push payment
// POST /api/v1/payments/stk-push
// Body: { orderId, phoneNumber, amount, accountReference?, transactionDesc? }
router.post("/stk-push", paymentController.initiateSTKPush);

// Check the status of a specific payment
// GET /api/v1/payments/:paymentId/status
router.get("/:paymentId/status", paymentController.querySTKPushStatus);

router.get("/my-payments", paymentController.getUserPayments);

router.get("/:id", paymentController.getPayment);

router.patch("/:paymentId/cancel", paymentController.cancelPayment);

/**
 * ADMIN ONLY ROUTES
 * These routes require admin privileges
 */
router.use(authController.restrictTo("admin", "super-admin"));

router.get("/", paymentController.getAllPayments);

router.get("/stats/summary", paymentController.getPaymentStats);

router.post("/cleanup/expired", paymentController.cleanupExpiredPayments);

module.exports = router;
