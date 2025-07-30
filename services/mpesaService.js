const axios = require("axios");
const Payment = require("../models/paymentModel");

/**
 *M-Pesa STK Push Service
 *This service handles all M-Pesa STK Push operations:
 * 1. Getting OAuth tokens.
 * 2. Initiating STK push payments.
 * 3. Processing payment callbacks.
 * 4. Querying payment status.
 */
class MpesaService {
  constructor() {
    this.consumerKey = process.env.MPESA_CONSUMER_KEY;
    this.consumerSecret = process.env.MPESA_CONSUMER_SECRET;
    this.passkey = process.env.MPESA_PASSKEY;
    this.shortcode = process.env.MPESA_SHORTCODE;
    this.baseURL =
      process.env.NODE_ENV === "production"
        ? "https://api.safaricom.co.ke" //Production
        : "https://sandbox.safaricom.co.ke"; //Sandbox/Testing
    this.callbackURL = process.env.MPESA_CALLBACK_URL;
    this.timeoutURL = process.env.MPESA_TIMEOUT_URL;

    // Debug constructor values
    console.log('🔧 MpesaService Constructor Debug:');
    console.log('Consumer Key:', this.consumerKey ? `Found (${this.consumerKey.length} chars)` : 'Missing ❌');
    console.log('Consumer Secret:', this.consumerSecret ? `Found (${this.consumerSecret.length} chars)` : 'Missing ❌');
    console.log('Base URL:', this.baseURL);
    console.log('NODE_ENV:', process.env.NODE_ENV);
  }

  /**
   * Get OAuth access token from M-Pesa.
   * This token is required for all M-Pesa API calls.
   * @returns {string} Access token.
   * @throws {Error} If token generation fails.
   */
  async getAccessToken() {
    try {
      console.log('🔍 getAccessToken Debug:');
      console.log('Consumer Key:', this.consumerKey ? 'Present' : 'Missing');
      console.log('Consumer Secret:', this.consumerSecret ? 'Present' : 'Missing');
      console.log('Base URL:', this.baseURL);
      
      // Check for undefined/null values
      if (!this.consumerKey || !this.consumerSecret) {
        throw new Error('Consumer Key or Secret is missing');
      }

      const auth = Buffer.from(
        `${this.consumerKey}:${this.consumerSecret}`
      ).toString("base64");

      console.log('Auth header length:', auth.length);
      console.log('Auth preview:', auth.substring(0, 30) + '...');

      const url = `${this.baseURL}/oauth/v1/generate?grant_type=client_credentials`;
      console.log('Request URL:', url);

      const response = await axios.get(url, {
        headers: {
          Authorization: `Basic ${auth}`,
        },
        timeout: 30000, // 30 second timeout
      });

      console.log('✅ OAuth Success:', response.data);
      return response.data.access_token;
    } catch (error) {
      console.error('❌ OAuth Error Details:');
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      console.error('Status:', error.response?.status);
      console.error('Status text:', error.response?.statusText);
      console.error('Response data:', JSON.stringify(error.response?.data, null, 2));
      console.error('Request URL:', error.config?.url);
      console.error('Request headers:', JSON.stringify(error.config?.headers, null, 2));
      
      throw new Error("Failed to get M-Pesa access token");
    }
  }

  /**
   * Generate password for STK push request.
   * Password = Base64(BusinessShortCode + Passkey + Timestamp).
   *
   * @returns {object} Object containing password and timestamp.
   */
  generatePassword() {
    // Generate timestamp in YYYYMMDDHHMMSS format.
    const timestamp = new Date()
      .toISOString()
      .replace(/[^0-9]/g, "")
      .slice(0, -3);

    // Create password by combining shortcode, passkey, and timestamp.
    const password = Buffer.from(
      `${this.shortcode}${this.passkey}${timestamp}`
    ).toString("base64");
    return { password, timestamp };
  }

  /**
   * Initiate STK Push payment.
   * This sends a payment prompt to the customer's phone.
   * @param {string} phoneNumber - Customer phone number (254XXXXXXXXX format).
   * @param {number} amount - Payment amount in KES.
   * @param {string} accountReference - Your reference (e.g., ORDER123).
   * @param {string} transactionDesc - Description shown to customer.
   * @param {string} paymentId - Internal payment ID for tracking.
   * @returns {object} M-Pesa STK push response.
   * @throws {Error} If STK push fails.
   */
  async initiateSTKPush(
    phoneNumber,
    amount,
    accountReference,
    transactionDesc,
    paymentId
  ) {
    try {
      console.log(
        `🚀 Initiating STK push for ${phoneNumber}, Amount: KES ${amount}`
      );

      // Get OAuth token.
      const accessToken = await this.getAccessToken();

      // Generate password and timestamp.
      const { password, timestamp } = this.generatePassword();

      // Prepare STK push request.
      const requestBody = {
        BusinessShortCode: this.shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: "CustomerPayBillOnline",
        Amount: Math.round(amount),
        PartyA: phoneNumber,
        PartyB: this.shortcode,
        PhoneNumber: phoneNumber,
        CallBackURL: `${this.callbackURL}/stk-callback`,
        AccountReference: accountReference || paymentId,
        TransactionDesc:
          transactionDesc || `Payment for order ${accountReference}`,
      };

      // Send STK push request to M-Pesa.
      const response = await axios.post(
        `${this.baseURL}/mpesa/stkpush/v1/processrequest`,
        requestBody,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
        }
      );

      console.log("✅ STK push initiated successfully:", response.data);
      return response.data;
    } catch (error) {
      console.error(
        "❌ STK Push error:",
        error.response?.data || error.message
      );
      // Extract meaningful error message
      const errorMessage =
        error.response?.data?.errorMessage ||
        error.response?.data?.ResponseDescription ||
        "STK Push failed";

      throw new Error(errorMessage);
    }
  }

  /**
   * Query STK Push payment status.
   * Use this to check if a payment is still pending or has completed.
   *
   * @param {string} checkoutRequestId - Checkout request ID from STK push.
   * @returns {object} Payment status response.
   * @throws {Error} If query fails.
   */
  async querySTKPushStatus(checkoutRequestId) {
    try {
      console.log(`🔍 Querying STK push status for: ${checkoutRequestId}`);

      const accessToken = await this.getAccessToken();
      const { password, timestamp } = this.generatePassword();

      const requestBody = {
        BusinessShortCode: this.shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      };

      const response = await axios.post(
        `${this.baseURL}/mpesa/stkpushquery/v1/query`,
        requestBody,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
        }
      );

      console.log("📊 STK push status:", response.data);
      return response.data;
    } catch (error) {
      console.error(
        "STK Push query error:",
        error.response?.data || error.message
      );
      throw new Error("Failed to query STK Push status");
    }
  }

  /**
   * Process STK Push callback from M-Pesa.
   * M-Pesa calls this when customer completes/cancels payment.
   * @param {object} callbackData - Callback data from M-Pesa.
   * @returns {object} Updated payment record.
   * @throws {Error} If processing fails.
   */
  async processSTKCallback(callbackData) {
    try {
      console.log(
        "📨 Processing STK callback:",
        JSON.stringify(callbackData, null, 2)
      );
      const { Body } = callbackData;
      const { stkCallback } = Body;

      // Find the payment record using checkout request ID.
      const payment = await Payment.findByCheckoutRequestId(
        stkCallback.CheckoutRequestID
      );
      if (!payment) {
        throw new Error(
          `Payment not found for CheckoutRequestID: ${stkCallback.CheckoutRequestID}`
        );
      }

      // Store the full callback response for debugging.
      payment.apiResponses.callbackResponse = callbackData;

      if (stkCallback.ResultCode === 0) {
        console.log("✅ Payment successful");

        // Extract payment details from callback metadata.
        const callbackMetadata = stkCallback.CallbackMetadata?.Item || [];
        const getMetadataValue = (name) => {
          const item = callbackMetadata.find((item) => item.Name === name);
          return item ? item.Value : null;
        };

        // Update payment with success details.
        payment.status = "completed";
        payment.mpesaDetails.resultCode = stkCallback.ResultCode.toString();
        payment.mpesaDetails.resultDesc = stkCallback.ResultDesc;
        payment.mpesaDetails.transactionId =
          getMetadataValue("MpesaReceiptNumber");
        payment.mpesaDetails.transactionDate =
          getMetadataValue("TransactionDate")?.toString();
        // payment.mpesaDetails.phoneNumber =
        //   getMetadataValue("PhoneNumber")?.toString();
        // Verify the phone number matches.
        const callbackPhone = getMetadataValue("PhoneNumber")?.toString();
        if (callbackPhone) {
          payment.mpesaDetails.phoneNumber = callbackPhone;
        }

        // Update balance if available.
        if (getMetadataValue("Balance")) {
          payment.mpesaDetails.orgAccountBalance =
            getMetadataValue("Balance").toString();
        }
      } else {
        console.log("❌ Payment failed or cancelled");
        payment.status = "failed";
        payment.mpesaDetails.resultCode = stkCallback.ResultCode.toString();
        payment.mpesaDetails.resultDesc = stkCallback.ResultDesc;
      }

      // Save updated payment.
      await payment.save();

      console.log(
        `💾 Payment updated: ${payment._id} - Status: ${payment.status}`
      );
      return payment;
    } catch (error) {
      console.error("❌ Error processing STK callback:", error);
      throw error;
    }
  }

  /**
   * Format phone number to M-Pesa standard (254XXXXXXXXX).
   * Handles various input formats.
   *
   * @param {string} phoneNumber - Phone number in any format.
   * @returns {string} Formatted phone number.
   */
  formatPhoneNumber(phoneNumber) {
    let phone = phoneNumber.replace(/\s/g, ""); // Remove spaces

    if (phone.startsWith("0")) {
      phone = "254" + phone.substring(1); // 0712345678 → 254712345678
    } else if (phone.startsWith("+254")) {
      phone = phone.substring(1); // +254712345678 → 254712345678
    } else if (!phone.startsWith("254")) {
      phone = "254" + phone; // 712345678 → 254712345678
    }

    return phone;
  }

  /**
   * Validate if phone number is valid for M-Pesa
   *
   * @param {string} phoneNumber - Phone number to validate
   * @returns {boolean} True if valid
   */
  isValidPhoneNumber(phoneNumber) {
    const phone = this.formatPhoneNumber(phoneNumber);
    // Valid Kenyan numbers: 254 + (7XX or 1XX) + 8 digits
    return /^254[17]\d{8}$/.test(phone);
  }
}

module.exports = new MpesaService();