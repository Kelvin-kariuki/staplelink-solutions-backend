const mongoose = require("mongoose");

/**
 * Payment Schema for M-Pesa STK Push Integration
 * This schema handles STK Push payments only, keeping it simple and focused.
 * STK Push is when the customer receives a payment prompt on their phone.
 */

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
    enum: ["mpesa_stk", "cash_on_delivery", "mpesa_paybill", "mpesa_buygoods"],
    default: "mpesa",
  },
  // M-Pesa specific fields
  mpesaDetails: {
    phoneNumber: {
      type: String,
      validate: {
        validator: function (phone) {
          return /^(?:\+254|254|0)?([17]\d{8})$/.test(phone);
        },
        message: "Please provide a valid Kenyan phone number for M-Pesa",
      },
    },
    // STK Push specific
    checkoutRequestId: String, // STK push request ID
    merchantRequestId: String,
    // Common M-Pesa fields
    transactionId: String, // M-Pesa transaction ID
    mpesaReceiptNumber: String, // Same as transactionId but kept for clarity
    transactionDate: String, // Format: YYYYMMDDHHMMSS

    // Response codes
    responseCode: String,
    responseDescription: String,
    resultCode: String,
    resultDesc: String,

    // Additional M-Pesa fields
    accountReference: String,
    transactionDesc: String,

    // Paybill/Buy Goods specific
    businessShortCode: String, // Your paybill/till number
    billRefNumber: String, // Bill reference number for paybill

    // Customer details from M-Pesa
    firstName: String,
    middleName: String,
    lastName: String,
  },
  status: {
    type: String,
    enum: [
      "pending",
      "processing",
      "completed",
      "failed",
      "cancelled",
      "timeout",
    ],
    default: "pending",
  },
  transactionRef: {
    type: String,
    unique: true,
    // required: [true, "Transaction reference is required"],
  },
  // Store M-Pesa API responses
  apiResponses: {
    initiateResponse: {
      type: Object,
      select: false,
    },
    callbackResponse: {
      type: Object,
      select: false,
    },
    queryResponse: {
      type: Object,
      select: false,
    },
  },

  // Retry mechanism
  retryCount: {
    type: Number,
    default: 0,
    max: 3,
  },
  lastRetryAt: Date,
  // Timestamps
  createdAt: {
    type: Date,
    default: Date.now,
  },
  initiatedAt: Date,
  processedAt: Date,
  completedAt: Date,
  expiresAt: {
    type: Date,
    default: function () {
      return new Date(Date.now() + 5 * 60 * 1000); // 5 minutes from now
    },
    index: { expireAfterSeconds: 0 },
  },
});

// INDEXES
paymentSchema.index({ "mpesaDetails.checkoutRequestId": 1 });
paymentSchema.index({ "mpesaDetails.merchantRequestId": 1 });
paymentSchema.index({ "mpesaDetails.transactionId": 1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ user: 1, createdAt: -1 });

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

// Format phone number before saving
paymentSchema.pre("save", function (next) {
  if (this.mpesaDetails?.phoneNumber) {
    let phone = this.mpesaDetails.phoneNumber.replace(/\s/g, "");

    // Convert to 254 format
    if (phone.startsWith("0")) {
      phone = "254" + phone.substring(1);
    } else if (phone.startsWith("+254")) {
      phone = phone.substring(1);
    } else if (!phone.startsWith("254")) {
      phone = "254" + phone;
    }

    this.mpesaDetails.phoneNumber = phone;
  }
  next();
});

// Update timestamps based on status changes
paymentSchema.pre("save", function (next) {
  const now = new Date();

  if (this.isModified("status")) {
    switch (this.status) {
      case "processing":
        if (!this.initiatedAt) this.initiatedAt = now;
        break;
      case "completed":
        if (!this.completedAt) this.completedAt = now;
        if (!this.processedAt) this.processedAt = now;
        break;
      case "failed":
      case "cancelled":
      case "timeout":
        if (!this.processedAt) this.processedAt = now;
        break;
    }
  }

  next();
});

// METHODS
paymentSchema.methods.isExpired = function () {
  return this.expiresAt && new Date() > this.expiresAt;
};

paymentSchema.methods.canRetry = function () {
  return this.retryCount < 3 && ["failed", "timeout"].includes(this.status);
};

paymentSchema.methods.incrementRetry = function () {
  this.retryCount += 1;
  this.lastRetryAt = new Date();
  return this.save();
};

// STATICS
paymentSchema.statics.findByCheckoutRequestId = function (checkoutRequestId) {
  return this.findOne({ "mpesaDetails.checkoutRequestId": checkoutRequestId });
};

paymentSchema.statics.findByTransactionId = function (transactionId) {
  return this.findOne({ "mpesaDetails.transactionId": transactionId });
};

paymentSchema.statics.findPendingPayments = function () {
  return this.find({
    status: { $in: ["pending", "processing"] },
    expiresAt: { $gte: new Date() },
  });
};

const Payment = mongoose.model("Payment", paymentSchema);

module.exports = Payment;
