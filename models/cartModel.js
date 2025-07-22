const mongoose = require("mongoose");

const cartItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.ObjectId,
    ref: "Product",
    required: [true, "Cart item must reference a product"],
  },
  quantity: {
    type: Number,
    required: [true, "Quantity is required"],
    min: [1, "Quantity must be atleast 1"],
    max: [99, "Quantity cannot exceed 99"],
    default: 1,
  },
  price: {
    type: Number,
    required: [true, "Price is required"],
  },
  priceDiscount: {
    type: Number,
    default: 0,
  },
});

const cartSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.ObjectId,
    ref: "User",
    required: [true, "Cart must belong to a user"],
    unique: true,
  },
  items: [cartItemSchema],
  subTotal: {
    type: Number,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

//Virtual: Total items in cart
cartSchema.virtual("totalItems").get(function () {
  return this.items.reduce((total, item) => total + item.quantity, 0);
});

// MIDLEWARES
cartSchema.pre("save", function (next) {
  this.subTotal = this.items.reduce((total, item) => {
    return total + item.price * item.quantity;
  }, 0);
  this.updatedAt = Date.now;

  next();
});

const Cart = mongoose.model("Cart", cartSchema);

module.exports = Cart;
