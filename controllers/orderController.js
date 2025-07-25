const Order = require("../models/orderModel");
const Cart = require("../models/cartModel");
const Product = require("../models/productModel");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");

exports.createOrder = catchAsync(async (req, res, next) => {
  // Get user's cart
  const cart = await Cart.findOne({ user: req.user.id }).populate(
    "items.product"
  );

  if (!cart || cart.items.length === 0) {
    return next(new AppError("Cart is empty", 400));
  }

  // Validate cart items and stock availability
  const orderItems = [];
  let subtotal = 0;

  for (const cartItem of cart.items) {
    const product = cartItem.product;

    if (!product) {
      return next(
        new AppError("One or more products in cart no longer exist", 400)
      );
    }

    if (!product.inStock || product.stockQuantity < cartItem.quantity) {
      return next(new AppError(`Insufficient stock for ${product.name}`, 400));
    }

    const itemTotal = cartItem.price * cartItem.quantity;
    subtotal += itemTotal;

    orderItems.push({
      product: product._id,
      productName: product.name,
      productImage: product.images[0], // Store first image
      quantity: cartItem.quantity,
      price: cartItem.price,
      total: itemTotal,
    });
  }

  const deliveryFees = 200;
  //   const total = subtotal + deliveryFees;
  const total = subtotal;

  // Create order
  const order = await Order.create({
    user: req.user.id,
    items: orderItems,
    subtotal,
    // deliveryFees,
    total,
  });

  // Update product stock quantities
  for (const cartItem of cart.items) {
    await Product.findByIdAndUpdate(cartItem.product._id, {
      $inc: { stockQuantity: -cartItem.quantity },
      $set: { inStock: cartItem.product.stockQuantity - cartItem.quantity > 0 },
    });
  }

  // Clear the cart
  await Cart.findOneAndUpdate(
    { user: req.user.id },
    { items: [], subTotal: 0 }
  );

  // Populate order for response
  await order.populate({
    path: "items.product",
    select: "firstName lastName images category",
  });

  res.status(201).json({
    status: "success",
    message: "Order created successfully",
    data: {
      order,
    },
  });
});

// Get all orders for current user
exports.getMyOrders = catchAsync(async (req, res, next) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  // Build filter
  const filter = { user: req.user.id };

  if (req.query.status) {
    filter.status = req.query.status;
  }

  // Get orders with pagination
  const orders = await Order.find(filter)
    .populate({
      path: "items.product",
      select: "firstName lastName images category",
    })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  // Get total count for pagination
  const totalOrders = await Order.countDocuments(filter);
  const totalPages = Math.ceil(totalOrders / limit);

  res.status(200).json({
    status: "success",
    results: orders.length,
    pagination: {
      currentPage: page,
      totalPages,
      totalOrders,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
    data: {
      orders,
    },
  });
});

//Order details
exports.getOrder = catchAsync(async (req, res, next) => {
  const order = await Order.findOne({
    _id: req.params.id,
    user: req.user.id,
  }).populate([
    {
      path: "items.product",
      select: "firstName lastName images category",
    },
    {
      path: "payment",
    },
  ]);

  if (!order) {
    return next(new AppError("Order not found", 404));
  }

  res.status(200).json({
    status: "success",
    data: {
      order,
    },
  });
});

// Cancel order (only if status is pending or confirmed)
exports.cancelOrder = catchAsync(async (req, res, next) => {
  const order = await Order.findOne({
    _id: req.params.id,
    user: req.user.id,
  });

  if (!order) {
    return next(new AppError("Order not found", 404));
  }

  if (!["pending", "confirmed"].includes(order.status)) {
    return next(new AppError("Order cannot be cancelled at this stage", 400));
  }

  // Restore product stock quantities
  for (const item of order.items) {
    await Product.findByIdAndUpdate(item.product, {
      $inc: { stockQuantity: item.quantity },
      $set: { inStock: true },
    });
  }

  order.status = "cancelled";
  await order.save();

  res.status(200).json({
    status: "success",
    message: "Order cancelled successfully",
    data: {
      order,
    },
  });
});

//ADMIN CONTROLL ACTIONS (Admin only)
exports.getAllOrders = catchAsync(async (req, res, next) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  // Build filter
  const filter = {};

  if (req.query.status) {
    filter.status = req.query.status;
  }

  if (req.query.paymentStatus) {
    filter.paymentStatus = req.query.paymentStatus;
  }

  if (req.query.user) {
    filter.user = req.query.user;
  }

  // Date range filter
  if (req.query.startDate || req.query.endDate) {
    filter.createdAt = {};
    if (req.query.startDate) {
      filter.createdAt.$gte = new Date(req.query.startDate);
    }
    if (req.query.endDate) {
      filter.createdAt.$lte = new Date(req.query.endDate);
    }
  }

  const orders = await Order.find(filter)
    .populate([
      {
        path: "user",
        select: "firstName lastName email phone",
      },
      {
        path: "items.product",
        select: "name images category",
      },
    ])
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  const totalOrders = await Order.countDocuments(filter);
  const totalPages = Math.ceil(totalOrders / limit);

  res.status(200).json({
    status: "success",
    results: orders.length,
    pagination: {
      currentPage: page,
      totalPages,
      totalOrders,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
    data: {
      orders,
    },
  });
});

// Update order status (Admin only)
exports.updateOrderStatus = catchAsync(async (req, res, next) => {
  const { status } = req.body;
  const validStatuses = [
    "pending",
    "confirmed",
    "processing",
    "shipped",
    "delivered",
    "cancelled",
  ];

  if (!status || !validStatuses.includes(status)) {
    return next(new AppError("Invalid status", 400));
  }

  const order = await Order.findById(req.params.id);

  if (!order) {
    return next(new AppError("Order not found", 404));
  }

  // Set appropriate timestamps
  const now = new Date();

  if (status === "confirmed" && order.status === "pending") {
    order.confirmedAt = now;
  } else if (status === "shipped" && order.status !== "shipped") {
    order.shippedAt = now;
  } else if (status === "delivered" && order.status !== "delivered") {
    order.deliveredAt = now;
  } else if (
    status === "cancelled" &&
    !["cancelled", "delivered"].includes(order.status)
  ) {
    // Restore product stock if cancelling
    for (const item of order.items) {
      await Product.findByIdAndUpdate(item.product, {
        $inc: { stockQuantity: item.quantity },
        $set: { inStock: true },
      });
    }
  }

  order.status = status;
  await order.save();

  await order.populate([
    {
      path: "user",
      select: "firstName lastName email phone",
    },
    {
      path: "items.product",
      select: "name images category",
    },
  ]);

  res.status(200).json({
    status: "success",
    message: "Order status updated successfully",
    data: {
      order,
    },
  });
});

// Get order statistics (Admin only)
exports.getOrderStats = catchAsync(async (req, res, next) => {
  const stats = await Order.aggregate([
    {
      $group: {
        _id: "$status",
        count: { $sum: 1 },
        totalValue: { $sum: "$total" },
      },
    },
  ]);

  const totalOrders = await Order.countDocuments();
  const totalRevenue = await Order.aggregate([
    {
      $match: { status: { $ne: "cancelled" } },
    },
    {
      $group: {
        _id: null,
        total: { $sum: "$total" },
      },
    },
  ]);

  // Monthly stats for current year
  const monthlyStats = await Order.aggregate([
    {
      $match: {
        createdAt: {
          $gte: new Date(new Date().getFullYear(), 0, 1),
        },
        status: { $ne: "cancelled" },
      },
    },
    {
      $group: {
        _id: {
          month: { $month: "$createdAt" },
          year: { $year: "$createdAt" },
        },
        orders: { $sum: 1 },
        revenue: { $sum: "$total" },
      },
    },
    {
      $sort: { "_id.month": 1 },
    },
  ]);

  res.status(200).json({
    status: "success",
    data: {
      totalOrders,
      totalRevenue: totalRevenue[0]?.total || 0,
      statusBreakdown: stats,
      monthlyStats,
    },
  });
});
