class APIFeatures {
  /**
   * APIFeatures - A utility class for enhancing MongoDB queries with common API features.
   *
   * This class provides a fluent interface for adding filtering, sorting, field selection,
   * and pagination to MongoDB queries. It's designed to work with query strings from
   * Express.js requests to create dynamic, feature-rich API endpoints.
   *
   * @param {Object} query - The initial MongoDB query object (e.g., Product.find())
   * @param {Object} queryString - The query string parameters from the HTTP request (req.query)
   */
  constructor(query, queryString) {
    this.query = query;
    this.queryString = queryString;
  }

  /**
   * filter() - Applies filtering conditions to the MongoDB query
   *
   * This method handles two types of filtering:
   * 1A) Basic filtering: Converts query parameters into MongoDB filter conditions
   * 1B) Advanced filtering: Supports comparison operators (gte, gt, lte, lt)
   *
   * @returns {APIFeatures} Returns 'this' to enable method chaining
   */

  filter() {
    // 1A) Basic Filtering
    const queryObject = { ...this.queryString };
    const excludedFields = ["page", "sort", "limit", "fields"];
    excludedFields.forEach((el) => delete queryObject[el]);

    //1B) Advanced Filtering
    let queryStr = JSON.stringify(queryObject);
    queryStr = queryStr.replace(/\b(gte|gt|lte|lt)\b/g, (match) => `$${match}`);
    this.query = this.query.find(JSON.parse(queryStr));

    return this;
  }

  /**
   * sort() - Applies sorting to the MongoDB query
   *
   * Allows sorting by one or multiple fields. If no sort parameter is provided,
   * defaults to sorting by creation date (newest first).
   *
   * @returns {APIFeatures} Returns 'this' to enable method chaining
   */
  sort() {
    if (this.queryString.sort) {
      const fields = this.queryString.sort.split(",").join(" ");
      this.query = this.query.select(fields);
    } else {
      this.query = this.query.select("-createdAt");
    }

    return this;
  }

  /**
   * limitFields() - Controls which fields are returned in the query results
   *
   * This method implements field selection/projection, allowing clients to request
   * only specific fields to reduce bandwidth and improve performance.
   *
   * @returns {APIFeatures} Returns 'this' to enable method chaining
   */
  limitFields() {
    if (this.queryString.fields) {
      const fields = this.queryString.fields.split(",").join(" ");
      this.query = this.query.select(fields);
    } else {
      this.query = this.query.select("-__v");
    }

    return this;
  }

  /**
   * paginate() - Implements pagination for the query results
   *
   * Divides large result sets into smaller, manageable pages to improve
   * performance and user experience.
   *
   * @returns {APIFeatures} Returns 'this' to enable method chaining
   */
  paginate() {
    const page = this.queryString.page * 1 || 1;
    const limit = this.queryString.limit * 1 || 100;
    const skip = (page - 1) * limit;
    this.query = this.query.skip(skip).limit(limit);

    return this;
  }
}

module.exports = APIFeatures;
