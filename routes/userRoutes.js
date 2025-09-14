const express = require("express");
const userController = require("../controllers/userController");
const authController = require("../controllers/authController");

const router = express.Router();

router.post("/signup", authController.signup);
router.post("/login", authController.login);
router.post("/forgotPassword", authController.forgotPassword);
router.get("/verifyResetToken/:token", authController.verifyResetToken);
router.post("/resetPassword/:token", authController.resetPassword);

//Protect all routes after this middleware
router.use(authController.protect);

router.patch("/updatedMyPassword", authController.updatePassword);

router.get("/me", userController.getMe, userController.getUserById);

router.patch("/updateMe", userController.updateMe);

router.delete("/deleteMe", userController.deleteMe);

//Restrict all routes after this middleware to be only opearated by admin.
router.use(authController.restrictTo("admin"));

router.post("/create-admin", authController.createAdmin);

router
  .route("/")
  .get(userController.getAllUsers)
  .post(userController.createUser);

router
  .route("/:id")
  .get(userController.getUserById)
  .patch(userController.updateUser)
  .delete(userController.deleteUser);

module.exports = router;
