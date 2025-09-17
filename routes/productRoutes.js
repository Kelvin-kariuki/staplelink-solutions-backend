const express = require("express");
const productController = require("../controllers/productController");

const router = express.Router();

router.get("/top-selling", productController.getTopSellingProducts);
router.get("/featured", productController.getFeaturedProducts);

router
  .route("/")
  .get(productController.getAllProducts)
  .post(
    productController.uploadProductImages,
    productController.resizeProductImages,
    productController.createProduct
  );

router
  .route("/:id")
  .get(productController.getProductById)
  .put(
    productController.setProductId,
    productController.uploadProductImages,
    productController.resizeProductImages,
    //productController.deleteOldImages,
    productController.updateProduct
  )
  .delete(productController.deleteProduct);

module.exports = router;
