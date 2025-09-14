const catchAsync = require("../utils/catchAsync");
const APPError = require("../utils/appError");
const APIFeatures = require("../utils/apiFeatures");

/**
 * HANDLER FACTORY PATTERN
 *
 * This is a factory function pattern that creates reusable CRUD (Create, Read, Update, Delete)
 * handler functions for different MongoDB models. Instead of writing separate handlers for
 * each model (Users, Products, Orders, etc.), we create generic handlers that work with any model.
 */

/**
 * getAll - Factory function that creates a handler to get all documents from a collection
 *
 * @param {Object} Model - The Mongoose model (e.g., Product, User, Order)
 * @param {Object} popOptions - Optional population options for referenced documents
 * @returns {Function} Express route handler function
 */
exports.getAll = (Model, popOptions) =>
  catchAsync(async (req, res, next) => {
    const features = new APIFeatures(Model.find(), req.query)
      .filter()
      .sort()
      .limitFields()
      .paginate();

    const documents = await features.query;

    // Get total count for pagination (without skip/limit)
    const totalDocuments = await Model.countDocuments();

    const pagination = {
      page: features.pagination?.page || 1,
      limit: features.pagination?.limit || 10,
      totalDocuments,
      totalPages: Math.ceil(
        totalDocuments / (features.pagination?.limit || 10)
      ),
      count: documents.length, // number of docs in current page
    };

    //Send response
    res.status(200).json({
      status: "success",
      results: documents.length,
      pagination,
      data: {
        documents,
      },
    });
  });

/**
 * getOne - Factory function that creates a handler to get a single document by ID
 *
 * This function handles retrieving a single document and supports population of
 * referenced documents (like getting user details for an order).
 *
 * @param {Object} Model - The Mongoose model
 * @param {Object} popOptions - Population options for referenced documents
 * @returns {Function} Express route handler function
 */
exports.getOne = (Model, popOptions) =>
  catchAsync(async (req, res, next) => {
    let query = Model.findById(req.params.id);
    if (popOptions) query = query.populate(popOptions);
    const document = await query;

    if (!document) {
      return next(new APPError("No document found with that ID", 404));
    }

    res.status(200).json({
      status: "success",
      data: {
        data: document,
      },
    });
  });

/**
 * createOne - Factory function that creates a handler to create a new document
 *
 * This function creates a new document using the request body data.
 * MongoDB/Mongoose will validate the data according to the schema.
 *
 * @param {Object} Model - The Mongoose model
 * @returns {Function} Express route handler function
 */

exports.createOne = (Model) =>
  catchAsync(async (req, res, next) => {
    const newDocument = await Model.create(req.body);

    res.status(201).json({
      status: "success",
      data: {
        data: newDocument,
      },
    });
  });

/**
 * updateOne - Factory function that creates a handler to update a document
 *
 * This function updates an existing document by ID using the request body data.
 * It returns the updated document and runs validation.
 *
 * @param {Object} Model - The Mongoose model
 * @returns {Function} Express route handler function
 *
 * - new: true - Returns the updated document instead of the original
 * - runValidators: true - Runs schema validation on the update
 */

exports.updateOne = (Model) =>
  catchAsync(async (req, res, next) => {
    const document = await Model.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });

    if (!document) {
      return next(new APPError("No document found with that ID", 404));
    }

    res.status(200).json({
      status: "success",
      data: {
        data: document,
      },
    });
  });

/**
 * deleteOne - Factory function that creates a handler to delete a document
 *
 * This function deletes a document by ID. Following REST conventions,
 * it returns no content (204 status) on successful deletion.
 *
 * @param {Object} Model - The Mongoose model
 * @returns {Function} Express route handler function
 */
exports.deleteOne = (Model) =>
  catchAsync(async (req, res, next) => {
    const document = await Model.findByIdAndDelete(req.params.id);

    if (!document) {
      return next(new APPError("No document found with that ID", 404));
    }

    res.status(204).json({
      status: "success",
      data: null,
    });
  });
