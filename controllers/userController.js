const User = require("../models/userModel");
const catchAsync = require("../utils/catchAsync");
const APPError = require("../utils/appError");
const factory = require("../controllers/handlerFactory");

/**
 * UTILITY FUNCTION: Filter Object Properties
 * Filters an object to only include allowed fields
 * @param {Object} obj - Object to filter
 * @param {...string} allowedFields - Fields to keep
 * @returns {Object} - Filtered object
 */
const filterObj = (obj, ...allowedFields) => {
  const newObj = {};
  Object.keys(obj).forEach((el) => {
    if (allowedFields.includes(el)) newObj[el] = obj[el];
  });
  return newObj;
};

/**
 * GET ME MIDDLEWARE
 * Sets the user ID parameter to current user's ID
 * Used before getUserById to get current user's data
 */
exports.getMe = (req, res, next) => {
  req.params.id = req.user.id;
  next();
};

/**
 * UPDATE ME CONTROLLER
 * Allows authenticated users to update their profile information
 * Excludes password updates (separate endpoint for security)
 */
exports.updateMe = catchAsync(async (req, res, next) => {
  //1)Create error if user POSTS password data.
  if (req.body.password || req.body.passwordConfirm) {
    return next(
      new APPError(
        "This route is not for password updates. Please use /updateMyPassword"
      )
    );
  }

  //2)Filtered out unwanted data name that are not allowed to be updated by this particular route.
  const filteredBody = filterObj(req.body, "name", "email");
  if (req.file) filteredBody.photo = req.file.filename;

  //3)Update user document
  const updatedUser = await User.findByIdAndUpdate(req.user.id, filteredBody, {
    new: true,
    runValidators: true,
  });
  res.status(200).json({
    status: "success",
    data: {
      user: updatedUser,
    },
  });
});

/**
 * DELETE ME CONTROLLER
 * Soft delete - marks user as inactive instead of removing from database
 * Preserves data integrity while hiding user from queries
 */
exports.deleteMe = catchAsync(async (req, res, next) => {
  await User.findByIdAndUpdate(req.user.id, {
    active: false,
  });

  res.status(204).json({
    status: "success",
    data: null,
  });
});

/**
 * CREATE USER CONTROLLER
 * Redirects to signup route - users should not be created directly
 * Admin user creation might be handled differently
 */
exports.createUser = (req, res) => {
  res.status(500).json({
    status: "success",
    message: "This route is not defined! Please use '/signup' instead",
  });
};

/**
 * ADMIN USER MANAGEMENT ROUTES
 * These routes use factory functions for CRUD operations
 * Typically restricted to admin users only
 */

exports.getAllUsers = factory.getAll(User);

exports.getUserById = factory.getOne(User);

exports.updateUser = factory.updateOne(User);

exports.deleteUser = factory.deleteOne(User);
