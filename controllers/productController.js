const multer = require("multer");
const sharp = require("sharp");
const Product = require("../models/productModel");
const factory = require("../controllers/handlerFactory");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");

const multerStorage = multer.memoryStorage();

const multerFilter = (req, file, cb) => {
  if (file.mimetype.startsWith("image")) {
    cb(null, true);
  } else {
    cb(new AppError("Not an image! Please upload only images.", 400), false);
  }
};

const upload = multer({
  storage: multerStorage,
  fileFilter: multerFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit per file.
    files: 10,
  },
});

// Handle multiple image uploads.
exports.uploadProductImages = upload.array("images", 10);

exports.resizeProductImages = catchAsync(async (req, res, next) => {
  if (!req.files || req.files.length === 0) return next();

  req.body.images = [];

  // Process each uploaded image.
  await Promise.all(
    req.files.map(async (file, index) => {
      const filename = `product-${req.params.id || "new"}-${Date.now()}-${
        index + 1
      }.jpeg`;

      await sharp(file.buffer)
        .resize(800, 800)
        .toFormat("jpeg")
        .jpeg({ quality: 90 })
        .toFile(`public/img/products/${filename}`);

      req.body.images.push(filename);
    })
  );

  console.log("🖼️ All images processed:", req.body.images);
  next();
});

exports.createProduct = catchAsync(async (req, res, next) => {
  // Create the product first to get the ID.
  const newProduct = await Product.create(req.body);

  // If there are processed images, update the product with the correct filenames.
  if (req.body.images && req.body.images.length > 0) {
    const updatedImages = req.body.images.map((img, index) => {
      const newFilename = `product-${newProduct._id}-${Date.now()}-${
        index + 1
      }.jpeg`;

      // Rename the actual file.
      const fs = require("fs");
      const oldPath = `public/img/products/${img}`;
      const newPath = `public/img/products/${newFilename}`;

      if (fs.existsSync(oldPath)) {
        fs.renameSync(oldPath, newPath);
      }

      return newFilename;
    });

    // Update the product with correct image filenames.
    newProduct.images = updatedImages;
    await newProduct.save({ validateBeforeSave: false });
  }

  res.status(201).json({
    status: "success",
    data: {
      data: newProduct,
    },
  });
});

// Custom update product to handle adding new images
exports.updateProduct = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);

  if (!product) {
    return next(new AppError("No product found with that ID", 404));
  }

  // 1. Get existing images that should be kept (from frontend)
  let existingImages = [];
  if (req.body.existingImages) {
    existingImages = Array.isArray(req.body.existingImages)
      ? req.body.existingImages
      : [req.body.existingImages];
  }

  // 2. Process new uploaded images
  let newImages = [];
  if (req.body.images && req.body.images.length > 0) {
    // These are the processed images from resizeProductImages middleware
    newImages = req.body.images;
  }

  // 3. Combine existing + new images
  const finalImages = [...existingImages, ...newImages];
  // console.log("📸 Final images array:", finalImages);

  // 4. Remove images array from req.body to avoid conflicts, then add the final array
  const updateData = { ...req.body };
  delete updateData.existingImages; // Remove this field as it's not part of the schema
  updateData.images = finalImages;

  // 5. Update the product
  const updatedProduct = await Product.findByIdAndUpdate(
    req.params.id,
    updateData,
    {
      new: true,
      runValidators: true,
    }
  );

  res.status(200).json({
    status: "success",
    data: {
      data: updatedProduct,
    },
  });
});

// Middleware to set product ID for image processing.
exports.setProductId = (req, res, next) => {
  if (req.params.id) {
    req.productId = req.params.id;
  }
  next();
};

// Additional helper function to delete old images when updating.
exports.deleteOldImages = catchAsync(async (req, res, next) => {
  if (!req.params.id || !req.files || req.files.length === 0) {
    return next();
  }

  const product = await Product.findById(req.params.id);

  if (product && product.images && product.images.length > 0) {
    const fs = require("fs");

    // Delete old image files
    product.images.forEach((image) => {
      const imagePath = `public/img/products/${image}`;
      if (fs.existsSync(imagePath)) {
        fs.unlinkSync(imagePath);
      }
    });
  }

  next();
});

exports.getAllProducts = factory.getAll(Product, {
  path: "virtualReviews",
});

exports.getProductById = factory.getOne(Product, { path: "reviews" });

// Get top selling products.
exports.getTopSellingProducts = catchAsync(async (req, res, next) => {
  const limit = parseInt(req.query.limit) || 6;

  const products = await Product.find({ inStock: true })
    .sort({ salesCount: -1, ratingsAverage: -1 })
    .limit(limit)
    .select("name price priceDiscount images ratingsAverage reviews category");

  res.status(200).json({
    status: "success",
    results: products.length,
    data: {
      data: products,
    },
  });
});

// Get featured products
exports.getFeaturedProducts = catchAsync(async (req, res, next) => {
  const limit = parseInt(req.query.limit) || 3;

  const products = await Product.find({
    isFeatured: true,
    inStock: true,
  })
    .sort({ featuredOrder: 1, createdAt: -1 })
    .limit(limit)
    .select("name price priceDiscount images ratingsAverage reviews category");

  res.status(200).json({
    status: "success",
    results: products.length,
    data: {
      data: products,
    },
  });
});

// exports.createProduct = factory.createOne(Product);

// exports.updateProduct = factory.updateOne(Product);

exports.deleteProduct = factory.deleteOne(Product);
