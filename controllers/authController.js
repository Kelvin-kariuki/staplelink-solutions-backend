const crypto = require("crypto");
const { promisify } = require("util");
const jwt = require("jsonwebtoken");
const User = require("../models/userModel");
const catchAsync = require("../utils/catchAsync");
const APPError = require("../utils/appError");
const Email = require("../utils/emails");

/**
 * UTILITY FUNCTION: Sign JWT Token
 * Creates a JSON Web Token for authenticated users
 * @param {string} id - User's unique identifier from database
 * @returns {string} - Signed JWT token
 */
const signToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN,
  });
};

/**
 * UTILITY FUNCTION: Create and Send JWT Token
 * Creates a JWT token, sets it as an HTTP-only cookie, and sends response
 * @param {Object} user - User object from database
 * @param {number} statusCode - HTTP status code to send
 * @param {Object} res - Express response object
 */
const createSendToken = (user, statusCode, res) => {
  const token = signToken(user._id);

  const cookieOptions = {
    expires: new Date(
      Date.now() + process.env.JWT_COOKIE_EXPIRES_IN * 24 * 60 * 60 * 1000 //Converting to milliseconds
    ),
    httpOnly: true,
  };

  if (process.env.NODE_ENV === "production") cookieOptions.secure = true;
  res.cookie("jwt", token, cookieOptions);

  //Remove password from the output
  user.password = undefined;

  res.status(statusCode).json({
    status: "success",
    token,
    data: {
      user,
    },
  });
};

/**
 * SIGNUP CONTROLLER
 * Handles new user registration
 * Creates user account, sends welcome email, and logs them in
 */
exports.signup = catchAsync(async (req, res, next) => {
  const newUser = await User.create({
    firstName: req.body.firstName,
    lastName: req.body.lastName,
    email: req.body.email,
    password: req.body.password,
    passwordConfirm: req.body.passwordConfirm,
  });

  const url = `${req.protocol}://${req.get("host")}/me`;
  console.log(url);
  await new Email(newUser, url).sendWelcome();

  createSendToken(newUser, 201, res);
});

/**
 * LOGIN CONTROLLER
 * Handles user authentication and login
 * Validates credentials and issues JWT token
 */
exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  //1)Check if email and password exist
  if (!email || !password) {
    return next(new APPError("Please provide email and password!", 400));
  }

  //2)Check if user exist and if password is correct.
  const user = await User.findOne({ email }).select("+password");

  if (!user || !(await user.correctPassword(password, user.password))) {
    return next(new APPError("Incorrect email or password", 401));
  }

  //3)If everything is ok, send token to client
  createSendToken(user, 200, res);
});

/**
 * PROTECT MIDDLEWARE
 * Protects routes by verifying JWT tokens
 * Ensures only authenticated users can access protected resources
 */
exports.protect = catchAsync(async (req, res, next) => {
  //1)Get token and check if it exists.
  let token;
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    return next(
      new APPError("You are not logged in!Please login to get access", 401)
    );
  }

  //2) Verification of token.
  const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET);

  //3)Check if user still exists.
  const currentUser = await User.findById(decoded.id);
  if (!currentUser) {
    return next(
      new APPError("The user belonging to this token nolonger exists!", 401)
    );
  }

  //4)Check if user changed password after the (token) JWT was issued.
  const passwordChanged = await currentUser.changedPasswordAfter(decoded.iat);

  if (passwordChanged) {
    return next(
      new APPError("User Recently changed password! Please log in again.", 401)
    );
  }

  //GRANT ACCESS TO THE PROTECTED ROUTE
  req.user = currentUser;
  next();
});

/**
 * RESTRICT TO MIDDLEWARE
 * Authorization middleware - restricts access based on user roles
 * @param {...string} roles - Allowed roles (e.g., 'admin', 'user', 'moderator')
 * @returns {Function} - Express middleware function
 */
exports.restrictTo = (...roles) => {
  return (req, res, next) => {
    //roles is an array => ['admin'], role as at now = 'user'
    if (!roles.includes(req.user.role)) {
      return next(
        new APPError(
          "You do not have the permission to perform this action!",
          403
        )
      );
    }
    next();
  };
};

/**
 * FORGOT PASSWORD CONTROLLER
 * Initiates password reset process
 * Generates reset token and sends reset email
 */
exports.forgotPassword = catchAsync(async (req, res, next) => {
  //1)Get user based on POSTED Email.
  const user = await User.findOne({ email: req.body.email });
  if (!user) {
    return next(new APPError("There is no user with that email address", 404));
  }

  //2)Generate the random reset token.
  const resetToken = user.createPasswordResetToken();
  await user.save({ validateBeforeSave: false });

  //3)Send it to user's email
  try {
    const resetURL = `${req.protocol}://${req.get(
      "host"
    )}/api/v1/users/resetPassword/${resetToken}`;
    await new Email(user, resetURL, resetToken).sendPasswordReset();

    res.status(200).json({
      status: "success",
      message: "Token sent to email!",
    });
  } catch (error) {
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save({ validateBeforeSave: false });

    return next(
      new APPError(
        "There was an error sending the token to the email. Try again later!",
        500
      )
    );
  }
});

/**
 * RESET PASSWORD CONTROLLER.
 * Completes password reset process after token verification.
 */
exports.resetPassword = catchAsync(async (req, res, next) => {
  const receivedToken = req.params.token.trim().replace(/\s+/g, "");

  const hashedToken = crypto
    .createHash("sha256")
    .update(receivedToken)
    .digest("hex");

  // User must exist & token must still be valid.
  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  });

  if (!user) {
    return next(new APPError("Token is invalid or has expired!", 400));
  }

  // Update password.
  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  // Send JWT (log user in immediately after reset)
  createSendToken(user, 200, res);
});

/**
 * VERIFY RESET TOKEN CONTROLLER.
 * Validates a reset token without changing password.
 */
exports.verifyResetToken = catchAsync(async (req, res, next) => {
  const receivedToken = req.params.token.trim().replace(/\s+/g, "");

  const hashedToken = crypto
    .createHash("sha256")
    .update(receivedToken)
    .digest("hex");

  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  });

  if (!user) {
    return next(new APPError("Token is invalid or has expired!", 400));
  }

  res.status(200).json({
    status: "success",
    message: "Token is valid",
  });
});

/**
 * RESET PASSWORD CONTROLLER.
 * Completes password reset process after token verification.
 */
exports.resetPassword = catchAsync(async (req, res, next) => {
  const receivedToken = req.params.token.trim().replace(/\s+/g, "");

  const hashedToken = crypto
    .createHash("sha256")
    .update(receivedToken)
    .digest("hex");

  // User must exist & token must still be valid
  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  });

  if (!user) {
    return next(new APPError("Token is invalid or has expired!", 400));
  }

  // Update password
  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  // Send JWT (log user in immediately after reset)
  createSendToken(user, 200, res);
});

/**
 * UPDATE PASSWORD CONTROLLER
 * Allows authenticated users to change their password
 * Requires current password for security
 */
exports.updatePassword = catchAsync(async (req, res, next) => {
  const { passwordCurrent, password, passwordConfirm } = req.body;
  if (!passwordCurrent || !password || !passwordConfirm) {
    return next(new APPError("Please provide current and new passwords.", 400));
  }

  //1)Get user from collection
  const currentUser = await User.findById(req.user.id).select("+password");

  //2)Check if POSTED current password is correct
  if (
    !(await currentUser.correctPassword(
      req.body.passwordCurrent,
      currentUser.password
    ))
  ) {
    return next(new APPError("Your current password is wrong!", 401));
  }

  //3) If so, update password
  currentUser.password = req.body.password;
  currentUser.passwordConfirm = req.body.passwordConfirm;
  await currentUser.save();

  //User.findByIdAndUpdate will not work as intended!

  //4)Log user in, send JWT
  createSendToken(currentUser, 200, res);
});

/**
 * CREATE ADMIN CONTROLLER
 * Protected route for existing admins to create new admin users
 * Use this after you have your first admin
 */
exports.createAdmin = catchAsync(async (req, res, next) => {
  const newAdmin = await User.create({
    firstName: req.body.firstName,
    lastName: req.body.lastName,
    email: req.body.email,
    phone: req.body.phone,
    password: req.body.password,
    passwordConfirm: req.body.passwordConfirm,
    role: "admin",
    address: req.body.address || {},
  });

  newAdmin.password = undefined;

  res.status(201).json({
    status: "success",
    data: {
      user: newAdmin,
    },
  });
});
