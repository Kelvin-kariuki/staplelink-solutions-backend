const User = require("../models/userModel");
const catchAsync = require("../utils/catchAsync");
const APPError = require("../utils/appError");
const factory = require("../controllers/handlerFactory");

exports.getMe = (req, res, next) => {
  req.params.id = req.user.id;
};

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

exports.deleteMe = catchAsync(async (req, res, next) => {
  await User.findByIdAndUpdate(req.user.id, {
    active: false,
  });

  res.status(204).json({
    status: "success",
    data: null,
  });
});

exports.createUser = (req, res) => {
  res.status(500).json({
    status: "success",
    message: "This route is not defined! Please use '/signup' instead",
  });
};

exports.getAllUsers = factory.getAll(User);

exports.getUserById = factory.getOne(User);

exports.updateUser = factory.updateOne(User);

exports.deleteUser = factory.deleteOne(User);
