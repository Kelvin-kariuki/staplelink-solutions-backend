const Cart = require("../models/cartModel");
const Product = require("../models/productModel");
const catchAsync = require("../utils/catchAsync");
const APPError = require("../utils/appError");
const { router } = require("../routes/cartRoutes");

//Get user's cart
exports.getCart = catchAsync(async (req, res, next) => {
  const cart = await Cart.findOne({ user: req.user.id }).populate({
    path: "items.product",
    select: "name price images inStock stockQuantity category description",
  });

  if (!cart) {
    return res.status(200).json({
      status: "success",
      data: {
        cart: {
          items: [],
          subTotal: 0,
          totalItems: 0,
        },
      },
    });
  }

  res.status(200).json({
    status: "success",
    results: cart.length,
    data: {
      cart,
    },
  });
});

exports.addToCart = catchAsync(async (req, res, next) => {
  const { productId, quantity = 1 } = req.body;

  //Check if product exist and is in stock
  const product = await Product.findById(productId);
  if (!product) {
    return next(new APPError("Product not found!", 404));
  }

  if (!product.inStock || product.stockQuantity < quantity) {
    return next(
      new APPError(
        "Product is out of stock or insufficient quantity available",
        400
      )
    );
  }

  //Find or create a cart for user
  let cart = await Cart.findOne({ user: req.user.id });
  if (!cart) {
    cart = new Cart({
      user: req.user.id,
      items: [],
    });
  }

  //Check if item already exists in cart
  const existingItemIndex = cart.items.findIndex(
    (item) => item.product.toString() === productId
  );

  const price = product.priceDiscount || product.price;
  if (existingItemIndex > -1) {
    //Update quantity if item exists
    const newQuantity = cart.items[existingItemIndex].quantity + quantity;

    if (newQuantity > product.stockQuantity) {
      return next(
        new APPError("Cannot add more items than available in stock", 400)
      );
    }

    if (newQuantity > 99) {
      return next(new APPError("Maximum quantity per item is 99", 400));
    }

    cart.items[existingItemIndex].quantity = newQuantity;
    cart.items[existingItemIndex].price = price;
  } else {
    //Add new item to cart
    cart.items.push({
      product: productId,
      quantity,
      price,
      priceDiscount: product.priceDiscount || 0,
    });
  }

  await cart.save();

  //Populate cart before sending response
  await cart.populate({
    path: "items.product",
    select: "name images price priceDiscount inStock stockQuantity",
  });

  res.status(200).json({
    status: "success",
    message: "Item added to cart succesfully",
    data: {
      cart,
    },
  });
});

exports.updateCartItem = catchAsync(async (req, res, next) => {
  const { itemId } = req.params;
  const { quantity } = req.body;

  if (!quantity || quantity < 1 || quantity > 99) {
    return next(new APPError("Quantity must be between 1 and 99", 400));
  }

  const cart = await Cart.findOne({ user: req.user.id });
  if (!cart) {
    return next(new APPError("Item not found in cart", 404));
  }

  const itemIndex = cart.items.findIndex(
    (item) => item._id.toString() === itemId
  );
  if (itemIndex === -1) {
    return next(new APPError("Item not found in cart", 404));
  }

  //Check product stock
  const product = await Product.findById(cart.items[itemIndex].product);
  if (!product || !product.inStock || product.stockQuantity < quantity) {
    return next(
      new APPError(
        "Product is out of stock or insufficient quantity available",
        400
      )
    );
  }

  //Update quantity and price
  cart.items[itemIndex].quantity = quantity;
  cart.items[itemIndex].price = product.priceDiscount || product.price;

  await cart.save();

  await cart.populate({
    path: "items.product",
    select: "name images price priceDiscount inStock stockQuantity",
  });

  res.status(200).json({
    status: "success",
    message: "Cart item updated succesfully",
    data: {
      cart,
    },
  });
});

//Remove item from cart
exports.removeFromCart = catchAsync(async (req, res, next) => {
  const { itemId } = req.params;

  const cart = await Cart.findOne({ user: req.user.id });
  if (!cart) {
    return next(new APPError("Cart not found", 404));
  }

  const itemIndex = cart.items.findIndex(
    (item) => item._id.toString() === itemId
  );
  if (itemIndex === -1) {
    return next(new APPError("Item not found in cart", 404));
  }

  cart.items.splice(itemIndex, 1);
  await cart.save();

  await cart.populate({
    path: "items.product",
    select: "name images price priceDiscount inStock stockQuantity",
  });

  res.status(200).json({
    status: "success",
    message: "Item removed from cart succesfully",
    data: {
      cart,
    },
  });
});

//Clear entire cart
exports.clearCart = catchAsync(async (req, res, next) => {
  await Cart.findByIdAndUpdate(
    { user: user.req.id },
    { items: [], subTotal: 0 },
    { new: true }
  );

  res.status(200).json({
    status: "success",
    message: "Cart cleared succesfully",
    data: {
      cart: {
        items: [],
        subTotal: 0,
        totalItems: 0,
      },
    },
  });
});

//Sync cart items with current product prices and availability
exports.syncCart = catchAsync(async (req, res, next) => {
  const cart = await Cart.findOne({ user: req.user.id });
  if (!cart) {
    return res.status(200).json({
      status: "success",
      data: {
        cart: {
          items: [],
          subTotal: 0,
          totalItems: 0,
        },
      },
    });
  }

  let hasChanges = false;
  const itemsToRemove = [];

  //Check each item in cart
  for (let i = 0; i < cart.items.length; i++) {
    const item = cart.items[i];
    const product = await Product.findById(item.product);

    if (!product || !product.inStock) {
      //Remove items that no longer exist or are out of stock
      itemsToRemove.push(i);
      hasChanges = true;
    } else {
      const currentPrice = product.priceDiscount || product.price;

      //update price if it has changed
      if (item.price !== currentPrice) {
        cart.items[i].price = currentPrice;
        cart.items[i].priceDiscount = product.priceDiscount || 0;
        hasChanges = true;
      }

      //Adjust quantity if it exceeds available stock
      if (item.quantity > product.stockQuantity) {
        cart.items[i].quantity = product.stockQuantity;
        hasChanges = true;
      }
    }
  }

  //Remove unavailable items(in reverse order to maintain indices)
  for (let i = itemsToRemove.length - 1; i >= 0; i--) {
    cart.items.splice(itemsToRemove[i], 1);
  }

  if (hasChanges) {
    await cart.save();
  }

  await cart.populate({
    path: "items.product",
    select: "name images price priceDiscount inStock stockQuantity",
  });

  res.status(200).json({
    status: "success",
    message: hasChanges ? "Cart synced and updated" : "Cart is up to date",
    data: {
      cart,
      hasChanges,
    },
  });
});
