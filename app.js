const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");

const app = express();

//Middlewaares
app.use(cors());
app.use(morgan("dev"));
app.use(express.json());
app.use(cookieParser());

//Routes
app.get("/", (req, res) => {
  res.send("APP is running");
});

module.exports = app;
