const mongoose = require("mongoose");
const dotenv = require("dotenv");
dotenv.config();

const app = require("./app");

process.on("uncaughtException", (err) => {
  console.log("UNCAUGHT EXCEPTION! 💥 SHUTTING DOWN...");
  console.log("Database Error: ", err.name, err.message);
  process.exit(1);
});

mongoose
  .connect(
    process.env.DATABASE_LOCAL
    // ,{useNewUrlParser: true,useUnifiedTopology: true,}
  )
  .then(() => {
    console.log("MongoDB Connection Succesful!");
  })
  .catch((err) => {
    console.error("MongoDB connection failed:", err.message);
  });

//Start Server
const PORT = process.env.PORT || 8000;
const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

process.on("unhandledRejection", (err) => {
  console.log("UNHANDLED REJECTION! 💥 SHUTTING DOWN...");
  console.log("Database Error:", err.name, err.message);
  server.close(() => {
    process.exit(1);
  });
});
