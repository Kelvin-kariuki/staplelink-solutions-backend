const Payment = require("../models/paymentModel");
const mpesaService = require("../services/mpesaService");
const catchAsync = require("../utils/catchAsync");
const APPError = require("../utils/appError");

/**
 * INITIATE STK PUSH PAYMENT
 *
 * This endpoint starts the M-Pesa payment process by:
 * 1. Validating the request data.
 * 2. Creating a payment record.
 * 3. Sending STK push to customer's phone.
 *
 * POST /api/v1/payments/stk-push
 * Body: { orderId, phoneNumber, amount, accountReference?, transactionDesc? }
 */
exports.initiateSTKPush = catchAsync(async (req, res, next) => {
  const { orderId, phoneNumber, amount, accountReference, transactionDesc } =
    req.body;
  const userId = req.user.id; // From auth middleware

  // 1. VALIDATE REQUIRED FIELDS.
  if (!orderId || !phoneNumber || !amount) {
    return next(
      new APPError("Order ID, phone number, and amount are required", 400)
    );
  }

  // 2. VALIDATE PHONE NUMBER FORMAT.
  if (!mpesaService.isValidPhoneNumber(phoneNumber)) {
    return next(
      new APPError(
        "Please provide a valid Kenyan phone number (e.g., 0712345678)",
        400
      )
    );
  }

  // 3. VALIDATE AMOUNT.
  if (amount < 1) {
    return next(new APPError("Amount must be at least 1 KES", 400));
  }

  // Format phone number to M-Pesa standard.
  const formattedPhone = mpesaService.formatPhoneNumber(phoneNumber);

  // 4. CHECK FOR EXISTING PAYMENT.
  const existingPayment = await Payment.findOne({ order: orderId });
  if (existingPayment && existingPayment.status === "completed") {
    return next(new APPError("Payment already completed for this order", 400));
  }

  let payment;
  try {
    // 5. CREATE OR UPDATE PAYMENT RECORD.

    if (
      existingPayment &&
      ["pending", "failed", "timeout"].includes(existingPayment.status)
    ) {
      // Update existing failed/expired payment.
      console.log(`♻️ Reusing existing payment: ${existingPayment._id}`);

      payment = existingPayment;
      payment.amount = amount;
      payment.status = "pending";
      payment.mpesaDetails.phoneNumber = formattedPhone;
      payment.mpesaDetails.accountReference =
        accountReference || payment.transactionRef;
      payment.mpesaDetails.transactionDesc =
        transactionDesc || `Payment for order ${orderId}`;
      payment.expiresAt = new Date(Date.now() + 5 * 60 * 1000); // Reset expiry to 5 minutes.

      // Clear previous M-Pesa details.
      payment.mpesaDetails.checkoutRequestId = undefined;
      payment.mpesaDetails.merchantRequestId = undefined;
      payment.mpesaDetails.transactionId = undefined;
      payment.mpesaDetails.resultCode = undefined;
      payment.mpesaDetails.resultDescription = undefined;
    } else {
      // Create new payment.
      console.log(`🆕 Creating new payment for order: ${orderId}`);

      payment = new Payment({
        order: orderId,
        user: userId,
        amount,
        paymentMethod: "mpesa_stk",
        mpesaDetails: {
          phoneNumber: formattedPhone,
          accountReference: accountReference,
          transactionDesc: transactionDesc || `Payment for order ${orderId}`,
        },
      });
    }

    await payment.save();
    console.log(`💾 Payment saved: ${payment._id} - ${payment.transactionRef}`);

    // 6. INITIATE STK PUSH.
    console.log(`📱 Initiating STK push for payment: ${payment._id}`);

    const stkResponse = await mpesaService.initiateSTKPush(
      formattedPhone,
      amount,
      payment.mpesaDetails.accountReference || payment.transactionRef,
      payment.mpesaDetails.transactionDesc,
      payment._id.toString()
    );

    // 7. UPDATE PAYMENT WITH STK RESPONSE
    payment.status = "processing";
    payment.mpesaDetails.checkoutRequestId = stkResponse.CheckoutRequestID;
    payment.mpesaDetails.merchantRequestId = stkResponse.MerchantRequestID;
    payment.mpesaDetails.responseCode = stkResponse.ResponseCode;
    payment.mpesaDetails.responseDescription = stkResponse.ResponseDescription;
    payment.apiResponses.initiateResponse = stkResponse;

    await payment.save();

    console.log(`✅ STK push successful for payment: ${payment._id}`);

    // 8. SEND SUCCESS RESPONSE
    res.status(200).json({
      status: "success",
      message:
        "STK push sent successfully. Please check your phone and enter your M-Pesa PIN.",
      data: {
        paymentId: payment._id,
        transactionRef: payment.transactionRef,
        checkoutRequestId: stkResponse.CheckoutRequestID,
        responseCode: stkResponse.ResponseCode,
        responseDescription: stkResponse.ResponseDescription,
        amount: payment.amount,
        phoneNumber: formattedPhone,
      },
    });
  } catch (error) {
    console.error(
      `❌ STK push failed for payment: ${payment?._id}`,
      error.message
    );

    // Update payment status to failed if payment was created.
    if (payment) {
      payment.status = "failed";
      payment.mpesaDetails.resultDescription = error.message;
      await payment.save();
    }

    return next(new APPError(error.message, 500));
  }
});

/**
 * QUERY STK PUSH STATUS.
 *
 * Check the current status of an STK push payment.
 * Useful for checking if payment is still pending or has completed.
 *
 * GET /api/v1/payments/:paymentId/status.
 */
exports.querySTKPushStatus = catchAsync(async (req, res, next) => {
  const { paymentId } = req.params;

  // 1. FIND PAYMENT RECORD.
  const payment = await Payment.findById(paymentId);
  if (!payment) {
    return next(new APPError("Payment not found", 404));
  }

  // 2. CHECK IF PAYMENT HAS CHECKOUT REQUEST ID.
  if (!payment.mpesaDetails.checkoutRequestId) {
    return next(new APPError("Payment has not been initiated yet", 400));
  }

  // 3. CHECK IF PAYMENT ALREADY COMPLETED/FAILED.
  if (["completed", "failed", "cancelled"].includes(payment.status)) {
    return res.status(200).json({
      status: "success",
      message: "Payment status retrieved from database",
      data: {
        paymentId: payment._id,
        paymentStatus: payment.status,
        resultCode: payment.mpesaDetails.resultCode,
        resultDescription: payment.mpesaDetails.resultDescription,
        transactionId: payment.mpesaDetails.transactionId,
        amount: payment.amount,
        createdAt: payment.createdAt,
        completedAt: payment.completedAt,
      },
    });
  }

  try {
    // 4. QUERY M-PESA FOR CURRENT STATUS.
    console.log(`🔍 Querying M-Pesa status for payment: ${payment._id}`);

    const queryResponse = await mpesaService.querySTKPushStatus(
      payment.mpesaDetails.checkoutRequestId
    );

    // 5. UPDATE PAYMENT BASED ON QUERY RESPONSE.
    // ResultCode meanings:
    // "0" = Success (payment completed).
    // "1037" = STK push still processing (user hasn't entered PIN yet).
    // Other codes = Failed/Cancelled.

    if (queryResponse.ResultCode === "0") {
      // Payment completed successfully.
      payment.status = "completed";
      payment.mpesaDetails.resultCode = queryResponse.ResultCode;
      payment.mpesaDetails.resultDescription = queryResponse.ResultDesc;
    } else if (queryResponse.ResultCode !== "1037") {
      // Payment failed (1037 means still processing, so we don't update status).
      payment.status = "failed";
      payment.mpesaDetails.resultCode = queryResponse.ResultCode;
      payment.mpesaDetails.resultDescription = queryResponse.ResultDesc;
    }

    await payment.save();

    console.log(
      `📊 Status updated for payment: ${payment._id} - Status: ${payment.status}`
    );

    // 6. SEND RESPONSE
    res.status(200).json({
      status: "success",
      message: "Payment status retrieved successfully",
      data: {
        paymentId: payment._id,
        paymentStatus: payment.status,
        resultCode: queryResponse.ResultCode,
        resultDescription: queryResponse.ResultDesc,
        transactionId: payment.mpesaDetails.transactionId,
        amount: payment.amount,
        isProcessing: queryResponse.ResultCode === "1037", // Still processing.
        createdAt: payment.createdAt,
        completedAt: payment.completedAt,
      },
    });
  } catch (error) {
    console.error(
      `❌ Failed to query status for payment: ${payment._id}`,
      error.message
    );
    return next(new APPError(error.message, 500));
  }
});

/**
 * STK PUSH CALLBACK HANDLER.
 *
 * M-Pesa calls this endpoint when payment is completed/failed.
 * This is an automated webhook, not called by frontend.
 *
 * POST /api/v1/payments/stk-callback.
 */
exports.stkCallback = catchAsync(async (req, res, next) => {
  console.log("📨 Received STK callback from M-Pesa");

  try {
    // Process the callback and update payment.
    const payment = await mpesaService.processSTKCallback(req.body);

    // Always acknowledge receipt to M-Pesa (prevents retries).
    res.status(200).json({
      ResultCode: 0,
      ResultDesc: "Success",
      data: {
        payment,
      },
    });

    console.log(`✅ STK callback processed for payment: ${payment._id}`);

    // TODO: we will add webhook notifications here.
    // Example: Send email, update order status, emit socket event, etc.
    // if (payment.status === 'completed') {
    //   await orderService.markAsPaid(payment.order);
    //   await emailService.sendPaymentConfirmation(payment.user, payment);
    // }
  } catch (error) {
    console.error("❌ STK callback processing failed:", error.message);

    // Still acknowledge to M-Pesa to prevent retries.
    res.status(200).json({
      ResultCode: 0,
      ResultDesc: "Success",
    });
  }
});

/**
 * GET SINGLE PAYMENT
 *
 * Retrieve details of a specific payment.
 *
 * GET /api/v1/payments/:id
 */
exports.getPayment = catchAsync(async (req, res, next) => {
  const payment = await Payment.findById(req.params.id)
    .populate("order", "orderNumber items totalAmount")
    .populate("user", "name email phone");

  if (!payment) {
    return next(new APPError("Payment not found", 404));
  }

  // Check if user can access this payment (users can only see their own payments).
  if (
    req.user.role !== "admin" &&
    payment.user._id.toString() !== req.user.id
  ) {
    return next(
      new APPError("You do not have permission to view this payment", 403)
    );
  }

  res.status(200).json({
    status: "success",
    data: {
      payment,
    },
  });
});

/**
 * GET USER'S PAYMENTS
 *
 * Retrieve all payments for the authenticated user with pagination.
 *
 * GET /api/v1/payments/my-payments?page=1&limit=10&status=completed
 */
exports.getUserPayments = catchAsync(async (req, res, next) => {
  const userId = req.user.id;
  const { page = 1, limit = 10, status } = req.query;

  // Build query.
  const query = { user: userId };
  if (status) {
    query.status = status;
  }

  // Execute query with pagination.
  const payments = await Payment.find(query)
    .populate("order", "orderNumber totalAmount createdAt")
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  // Get total count for pagination.
  const total = await Payment.countDocuments(query);

  res.status(200).json({
    status: "success",
    results: payments.length,
    pagination: {
      currentPage: parseInt(page),
      totalPages: Math.ceil(total / limit),
      totalPayments: total,
      hasNextPage: page < Math.ceil(total / limit),
      hasPrevPage: page > 1,
    },
    data: {
      payments,
    },
  });
});

/**
 * CANCEL PENDING PAYMENT
 *
 * Cancel a payment that is still pending or processing.
 * Users can only cancel their own payments.
 *
 * PATCH /api/v1/payments/:paymentId/cancel
 */
exports.cancelPayment = catchAsync(async (req, res, next) => {
  const { paymentId } = req.params;

  // Find payment
  const payment = await Payment.findById(paymentId);
  if (!payment) {
    return next(new APPError("Payment not found", 404));
  }

  // Check ownership (users can only cancel their own payments)
  if (req.user.role !== "admin" && payment.user.toString() !== req.user.id) {
    return next(
      new APPError("You do not have permission to cancel this payment", 403)
    );
  }

  // Check if payment can be cancelled.
  if (!["pending", "processing"].includes(payment.status)) {
    return next(
      new APPError(
        "Cannot cancel this payment. Current status: " + payment.status,
        400
      )
    );
  }

  // Update payment status
  payment.status = "cancelled";
  payment.mpesaDetails.resultDescription = "Payment cancelled by user";
  await payment.save();

  console.log(`🚫 Payment cancelled: ${payment._id} by user: ${req.user.id}`);

  res.status(200).json({
    status: "success",
    message: "Payment cancelled successfully",
    data: {
      paymentId: payment._id,
      status: payment.status,
      transactionRef: payment.transactionRef,
    },
  });
});

/**
 * GET ALL PAYMENTS (ADMIN ONLY)
 *
 * Retrieve all payments with filtering and pagination.
 * Only accessible by admin users.
 *
 * GET /api/v1/payments?page=1&limit=10&status=completed&startDate=2024-01-01&endDate=2024-12-31
 */
exports.getAllPayments = catchAsync(async (req, res, next) => {
  const {
    page = 1,
    limit = 10,
    status,
    startDate,
    endDate,
    phoneNumber,
  } = req.query;

  // Build query filters
  let query = {};

  if (status) {
    query.status = status;
  }

  if (phoneNumber) {
    query["mpesaDetails.phoneNumber"] = new RegExp(
      phoneNumber.replace(/\D/g, ""),
      "i"
    );
  }

  // Date range filter
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) {
      query.createdAt.$gte = new Date(startDate);
    }
    if (endDate) {
      query.createdAt.$lte = new Date(endDate);
    }
  }

  // Execute query
  const payments = await Payment.find(query)
    .populate("order", "orderNumber totalAmount")
    .populate("user", "name email phone")
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const total = await Payment.countDocuments(query);

  res.status(200).json({
    status: "success",
    results: payments.length,
    pagination: {
      currentPage: parseInt(page),
      totalPages: Math.ceil(total / limit),
      totalPayments: total,
    },
    data: {
      payments,
    },
  });
});

/**
 * PAYMENT STATISTICS (ADMIN ONLY)
 *
 * Get payment statistics and summary data.
 *
 * GET /api/v1/payments/stats/summary?startDate=2024-01-01&endDate=2024-12-31
 */
exports.getPaymentStats = catchAsync(async (req, res, next) => {
  const { startDate, endDate } = req.query;

  // Build date filter
  const matchStage = {};
  if (startDate || endDate) {
    matchStage.createdAt = {};
    if (startDate) matchStage.createdAt.$gte = new Date(startDate);
    if (endDate) matchStage.createdAt.$lte = new Date(endDate);
  }

  // Get overall statistics
  const stats = await Payment.aggregate([
    { $match: matchStage },
    {
      $group: {
        _id: null,
        totalPayments: { $sum: 1 },
        totalAmount: { $sum: "$amount" },
        completedPayments: {
          $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
        },
        completedAmount: {
          $sum: { $cond: [{ $eq: ["$status", "completed"] }, "$amount", 0] },
        },
        failedPayments: {
          $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] },
        },
        pendingPayments: {
          $sum: {
            $cond: [{ $in: ["$status", ["pending", "processing"]] }, 1, 0],
          },
        },
        cancelledPayments: {
          $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] },
        },
        avgAmount: { $avg: "$amount" },
      },
    },
  ]);

  // Get daily payment counts (last 30 days)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const dailyStats = await Payment.aggregate([
    { $match: { createdAt: { $gte: thirtyDaysAgo } } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
        count: { $sum: 1 },
        amount: { $sum: "$amount" },
        successful: {
          $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
        },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  res.status(200).json({
    status: "success",
    data: {
      summary: stats[0] || {
        totalPayments: 0,
        totalAmount: 0,
        completedPayments: 0,
        completedAmount: 0,
        failedPayments: 0,
        pendingPayments: 0,
        cancelledPayments: 0,
        avgAmount: 0,
      },
      dailyStats,
      successRate: stats[0]
        ? ((stats[0].completedPayments / stats[0].totalPayments) * 100).toFixed(
            2
          ) + "%"
        : "0%",
    },
  });
});

/**
 * CLEANUP EXPIRED PAYMENTS
 *
 * Mark expired payments as timeout.
 * This can be called by a cron job or manually by admin.
 *
 * POST /api/v1/payments/cleanup/expired
 */
exports.cleanupExpiredPayments = catchAsync(async (req, res, next) => {
  console.log("🧹 Starting cleanup of expired payments...");

  // Find payments that are expired and still pending/processing
  const expiredPayments = await Payment.find({
    status: { $in: ["pending", "processing"] },
    expiresAt: { $lte: new Date() },
  });

  console.log(`Found ${expiredPayments.length} expired payments`);

  // Update all expired payments
  const updatePromises = expiredPayments.map((payment) => {
    payment.status = "timeout";
    payment.mpesaDetails.resultDescription =
      "Payment expired - customer did not complete payment within 5 minutes";
    return payment.save();
  });

  await Promise.all(updatePromises);

  console.log(`✅ Cleaned up ${expiredPayments.length} expired payments`);

  res.status(200).json({
    status: "success",
    message: `Successfully cleaned up ${expiredPayments.length} expired payments`,
    data: {
      cleanedUp: expiredPayments.length,
      expiredPaymentIds: expiredPayments.map((p) => p._id),
    },
  });
});
