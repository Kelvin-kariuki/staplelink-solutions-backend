const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");

const productRouter = require("./routes/productRoutes");

const app = express();

//Middlewaares
app.use(cors());
app.use(morgan("dev"));
app.use(express.json());
app.use(cookieParser());

//Routes
app.use("/api/v1/products", productRouter);


module.exports = app;
