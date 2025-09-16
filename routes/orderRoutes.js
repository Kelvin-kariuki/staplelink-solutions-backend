const express = require("express");
const orderController = require("../controllers/orderController");
const authController = require("../controllers/authController");

const router = express.Router();

// Protect all order routes - user must be logged in.
router.use(authController.protect);

// User routes.
router.post("/", orderController.createOrder);
router.get("/my-orders", orderController.getMyOrders);

router
  .route("/:id")
  .get(orderController.getOrder)
  .patch(orderController.cancelOrder); // Only for cancelling.

// Admin routes.
router.use(authController.restrictTo("admin"));

router.route("/admin/all").get(orderController.getAllOrders);

router.get("/admin/stats", orderController.getOrderStats);

router.route("/admin/:id/status").patch(orderController.updateOrderStatus);

module.exports = router;
