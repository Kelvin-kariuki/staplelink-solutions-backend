const express = require("express");
const paymentController = require("../controllers/mpesaController");
const authController = require("../controllers/authController");

const router = express.Router();

/**
 * PUBLIC ROUTES (No authentication required).
 * These are webhooks that M-Pesa calls directly.
 */

// M-Pesa STK Push callback - called when payment completes/fails.
router.post("/stk-callback", paymentController.stkCallback);

//PROTECTED ROUTES - Authentication required.
router.use(authController.protect);

router.post("/stk-push", paymentController.initiateSTKPush);

// USER PAYMENT ROUTES.
router.get("/:paymentId/status", paymentController.querySTKPushStatus);
router.get("/my-payments", paymentController.getUserPayments);
router.get("/:id", paymentController.getPayment);
router.patch("/:paymentId/cancel", paymentController.cancelPayment);

// ADMIN ONLY ROUTES.
router.use(authController.restrictTo("admin", "super-admin"));
router.get("/", paymentController.getAllPayments);
router.get("/stats/summary", paymentController.getPaymentStats);
router.post("/cleanup/expired", paymentController.cleanupExpiredPayments);

module.exports = router;
