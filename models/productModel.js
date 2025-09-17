const mongoose = require("mongoose");
const slugify = require("slugify");

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "A product must have a name"],
      unique: true,
      trim: true,
    },
    images: {
      type: [String],
      required: [true, "A least one product image is required"],
      validate: [(val) => val.length > 0, "Please provide at least one image"],
    },
    price: {
      type: Number,
      required: [true, "Product price is required"],
      min: [1, "Price cannot be negative"],
    },
    priceDiscount: {
      type: Number,
      validate: {
        validator: function (val) {
          return val < this.price;
        },
        message: "Discount price ({VALUE}) should be below regular price",
      },
    },
    category: {
      type: String,
      required: true,
      enum: [
        "Printers",
        "POS Systems",
        "CCTV Cameras",
        "ETR Machines",
        "Computer Accessories",
        "Monitors",
      ],
    },
    summary: {
      type: String,
      trim: true,
      required: [true, "A product must have a summary"],
    },
    description: {
      type: String,
      trim: true,
    },
    ratingsAverage: {
      type: Number,
      default: 4.5,
      min: [1, "Rating must be above 1.0"],
      max: [5, "Rating must be below or equal to 5.0"],
    },
    reviews: {
      type: Number,
      default: 0,
    },
    stockQuantity: { type: Number, default: 1 },
    inStock: {
      type: Boolean,
      default: true,
    },
    dimensions: {
      length: Number,
      width: Number,
      height: Number,
    },
    warranty: {
      type: String,
      default: "1 year",
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    salesCount: {
      type: Number,
      default: 0,
    },
    featuredOrder: {
      type: Number,
      default: 0,
    },
    createdAt: {
      type: Date,
      default: Date.now(),
    },
    updatedAt: {
      type: Date,
      default: Date.now(),
    },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

//Virtual populate: Product reviews
productSchema.virtual("virtualReviews", {
  ref: "Review",
  foreignField: "Product",
  localField: "_id",
});

//DOCUMENT MIDDLEWARE: runs before .save() and .create()
productSchema.pre("save", function (next) {
  this.inStock = this.stockQuantity > 0;
  next();
});

productSchema.pre("save", function (next) {
  this.slug = slugify(this.name, { lower: true });
  next();
});

productSchema.pre("save", function (next) {
  if (!this.isNew) {
    this.updatedAt = Date.now();
  }
  next();
});

productSchema.index({ salesCount: -1 });
productSchema.index({ isFeatured: 1, featuredOrder: 1 });
productSchema.index({ inStock: 1 });

const Product = mongoose.model("Product", productSchema);

module.exports = Product;
