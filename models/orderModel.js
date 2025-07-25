const mongoose = require("mongoose");
const { v4: uuidv4 } = require('uuid');

const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.ObjectId,
    ref: "Product",
    required: [true, "Order item must reference a product"],
  },
  productName: String, // Store at time of order
  productImage: String, // Store primary image
  quantity: {
    type: Number,
    required: [true, "Quantity is required"],
    min: [1, "Quantity must be at least 1"],
  },
  price: {
    type: Number,
    required: [true, "Price is required"],
  },
  total: {
    type: Number,
    required: [true, "Item total is required"],
  },
});

const orderSchema = new mongoose.Schema({
  orderNumber: {
    type: String,
    unique: true,
    // required: [true, "Order number is required"],
  },
  user: {
    type: mongoose.Schema.ObjectId,
    ref: "User",
    required: [true, "Order must belong to a user"],
  },
  items: [orderItemSchema],
  subtotal: {
    type: Number,
    required: [true, "Subtotal is required"],
  },
  shipping: {
    type: Number,
    default: 200, // Default shipping cost in KES
  },
  total: {
    type: Number,
    required: [true, "Total is required"],
  },
  // Delivery address
  shippingAddress: {
    firstName: String,
    lastName: String,
    street: String,
    city: String,
    county: String,
    postalCode: String,
    phone: String,
  },
  status: {
    type: String,
    enum: [
      "pending",
      "confirmed",
      "processing",
      "shipped",
      "delivered",
      "cancelled",
    ],
    default: "pending",
  },
  paymentStatus: {
    type: String,
    enum: ["pending", "paid", "failed"],
    default: "pending",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  confirmedAt: Date,
  shippedAt: Date,
  deliveredAt: Date,
});

// Virtual populate: Order payment
orderSchema.virtual("payment", {
  ref: "Payment",
  foreignField: "order",
  localField: "_id",
  justOne: true,
});

// MIDDLEWARES
//Generate order number before saving
orderSchema.pre("save", function (next) {
  if (this.isNew) {
    const shortId = uuidv4().replace(/-/g, "").substring(0, 8).toUpperCase();
    this.orderNumber = `ORD-${shortId}`;
  }
  next();
});

const Order = mongoose.model("Order", orderSchema);

module.exports = Order;
