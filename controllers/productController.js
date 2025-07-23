const Product = require("../models/productModel");
const factory = require("../controllers/handlerFactory");

exports.getAllProducts = factory.getAll(Product, {
  path: "reviews",
  select: "-__v -passwordChangedAt",
});

exports.getProductById = factory.getOne(Product, { path: "reviews" });

exports.createProduct = factory.createOne(Product);

exports.updateProduct = factory.updateOne(Product);

exports.deleteProduct = factory.deleteOne(Product);
