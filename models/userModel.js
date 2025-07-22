const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, "Full name is Required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      validate: {
        validator: function (email) {
          return /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/.test(email);
        },
        message: "Please provide a valid email",
      },
    },
    phone: {
      type: String,
      validate: {
        validator: function (phone) {
          return /^(?:\+254|0)[17]\d{8}$/.test(phone); // Kenyan phone format
        },
        message: "Please provide a valid Kenyan phone number",
      },
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: 8,
      select: false,
    },
    passwordConfirm: {
      type: String,
      required: [true, "Please confirm your password"],
      validate: {
        validator: function (el) {
          return el === this.password;
        },
        message: "Passwords are not the same!",
      },
    },
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
    address: {
      street: String,
      city: String,
      county: String,
      postalCode: String,
      country: { type: String, default: "Kenya" },
    },
    isActive: {
      type: Boolean,
      default: true,
      select: false,
    },
    // Security fields
    passwordChangedAt: Date,
    passwordResetToken: String,
    passwordResetExpires: Date,
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

//Virtuals
userSchema.virtual("fullname").get(function () {
  return `${this.firstName} ${this.lastName}`;
});

//Virtual populate
userSchema.virtual("orders", {
  ref: "Order",
  foreignField: "user",
  localField: "_id",
});

//Virtual populate: User's cart(1:1)
userSchema.virtual("cart", {
  ref: "Cart",
  foreignField: "user",
  localField: "_id",
  justOne: true,
});

//MIDDLEWARES
userSchema.pre("save", async function (next) {
  //Only run this function if password was actually modified
  if (!this.isModified("password")) return next();

  //Hash the password with cost of 12
  this.password = await bcrypt.hash(this.password, 12);

  //Delete passwordConfirm field
  this.passwordConfirm = undefined;

  if (!this.isNew) {
    this.passwordChangedAt = Date.now() - 1000;
  }

  next();
});

const User = mongoose.model("User", userSchema);

module.exports = User;
