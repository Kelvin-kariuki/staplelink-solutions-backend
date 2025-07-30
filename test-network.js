// test-network.js
require("dotenv").config();
const axios = require("axios");

async function testMpesaConnectivity() {
  console.log("🔍 Testing M-Pesa Sandbox connectivity...");

  // Debug: Show what we're getting from .env
  console.log(
    "🔑 Consumer Key:",
    process.env.MPESA_CONSUMER_KEY ? "Found ✅" : "Missing ❌"
  );
  console.log(
    "🔑 Consumer Secret:",
    process.env.MPESA_CONSUMER_SECRET ? "Found ✅" : "Missing ❌"
  );

  const consumerKey = process.env.MPESA_CONSUMER_KEY;
  const consumerSecret = process.env.MPESA_CONSUMER_SECRET;

  if (!consumerKey || !consumerSecret) {
    console.error("❌ Missing M-Pesa credentials in .env file");
    return;
  }

  try {
    // Test OAuth endpoint directly (M-Pesa sandbox root URL returns 404, which is normal)
    console.log("🔐 Testing OAuth endpoint...");
    const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString(
      "base64"
    );

    const oauthResponse = await axios.get(
      "https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials",
      {
        headers: {
          Authorization: `Basic ${auth}`,
        },
        timeout: 30000, // 30 seconds timeout
      }
    );

    console.log("✅ OAuth test successful!");
    console.log(
      "🎯 Access token received:",
      oauthResponse.data.access_token.substring(0, 30) + "..."
    );
    console.log(
      "⏰ Token expires in:",
      oauthResponse.data.expires_in,
      "seconds"
    );
    console.log(
      "\n🎉 M-Pesa connectivity is working! You can now test STK Push."
    );
  } catch (error) {
    console.error("❌ OAuth test failed:");
    console.error("Error code:", error.code);
    console.error("Error message:", error.message);

    if (error.response?.status) {
      console.error("HTTP Status:", error.response.status);
      console.error(
        "Response data:",
        JSON.stringify(error.response.data, null, 2)
      );
    }

    if (error.code === "ENOTFOUND") {
      console.log("\n🔧 DNS Resolution failed - try:");
      console.log("1. Change DNS to 8.8.8.8 and 8.8.4.4");
      console.log("2. Flush DNS cache: ipconfig /flushdns (Windows)");
      console.log("3. Try mobile hotspot");
      console.log("4. Check if corporate firewall blocks API calls");
    } else if (error.code === "ETIMEDOUT") {
      console.log("\n🔧 Request timed out - try:");
      console.log("1. Check network speed");
      console.log("2. Try mobile hotspot");
      console.log("3. Try again later");
    } else if (error.response?.status === 401) {
      console.log("\n🔧 Authentication failed - check:");
      console.log("1. Consumer Key and Secret are correct in Daraja portal");
      console.log("2. No extra spaces in .env file values");
      console.log("3. App is active in sandbox");
    } else if (error.response?.status === 400) {
      console.log("\n🔧 Bad request - check:");
      console.log("1. Consumer Key format is correct");
      console.log("2. No special characters causing issues");
    }
  }
}

// Run the test
testMpesaConnectivity();
