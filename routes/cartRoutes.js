const express = require("express");
const cartController = require("../controllers/cartController");
const authController = require("../controllers/authController");

const router = express.Router();

// Protect all cart routes - user must be logged in
router.use(authController.protect);

router.route("/").get(cartController.getCart).delete(cartController.clearCart);

router.post("/add", cartController.addToCart);
router.post("/sync", cartController.syncCart);

router
  .route("/items/:itemId")
  .patch(cartController.updateCartItem)
  .delete(cartController.removeFromCart);

module.exports = router;
