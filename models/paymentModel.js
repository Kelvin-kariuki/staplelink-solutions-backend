const { default: mongoose } = require("mongoose");

const paymentSchema = new mongoose.Schema({
  order: {
    type: mongoose.Schema.ObjectId,
    ref: "Order",
    required: [true, "Payment must be associated with an order"],
    unique: true,
  },
  user: {
    type: mongoose.Schema.ObjectId,
    ref: "User",
    required: [true, "Payment must be associated with a user"],
  },
  amount: {
    type: Number,
    required: [true, "Payment amount is required"],
    min: [1, "Amount must be at least 1"],
  },
  currency: {
    type: String,
    default: "KES",
    enum: ["KES"],
  },
  paymentMethod: {
    type: String,
    required: [true, "Payment method is required"],
    enum: ["mpesa", "cash_on_delivery"],
    default: "mpesa",
  },
  // M-Pesa specific fields
  mpesaDetails: {
    phoneNumber: {
      type: String,
      validate: {
        validator: function (phone) {
          return /^(?:\+254|0)[17]\d{8}$/.test(phone);
        },
        message: "Please provide a valid Kenyan phone number for M-Pesa",
      },
    },
    transactionId: String, // M-Pesa transaction ID
    checkoutRequestId: String, // STK push request ID
    merchantRequestId: String,
    resultCode: String,
    resultDesc: String,
    mpesaReceiptNumber: String,
  },
  status: {
    type: String,
    enum: ["pending", "processing", "completed", "failed", "cancelled"],
    default: "pending",
  },
  transactionRef: {
    type: String,
    unique: true,
    required: [true, "Transaction reference is required"],
  },
  // Store M-Pesa API responses
  gatewayResponse: {
    type: Object,
    select: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  processedAt: Date,
  completedAt: Date,
});

//MIDDLEWARES
// Generate transaction reference
paymentSchema.pre("save", function (next) {
  if (this.isNew) {
    this.transactionRef = `TXN-${Date.now()}-${Math.random()
      .toString(36)
      .substr(2, 9)
      .toUpperCase()}`;
  }
  next();
});

const Payment = mongoose.model("Payment", paymentSchema);

module.exports = Payment;
