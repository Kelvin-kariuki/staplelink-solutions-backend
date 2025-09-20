const nodemailer = require("nodemailer");
const pug = require("pug");
const { htmlToText } = require("html-to-text");

/**
 * Email utility class for handling all email operations in the application
 * Supports both development (local SMTP) and production (SendGrid) environments
 */
module.exports = class Email {
  /**
   * Constructor - Initializes email instance with user data and URL
   * @param {Object} user - User object containing email and name
   * @param {string} url - URL to be included in the email (activation links, reset links, etc.)
   * @param {null} [token=null] - token for resetting password.
   */
  constructor(user, url, token = null) {
    this.to = user.email;
    this.firstName = user.firstName
    this.url = url;
    this.token = token;
    this.from = `Kelvin Kariuki <${process.env.EMAIL_FROM}>`;
  }

  newTransport() {
    if (process.env.NODE_ENV === "production") {
      //SENDGRID/BREVO
      return nodemailer.createTransport({
        service: "SendGrid",
        auth: {
          user: process.env.SENDGRID_USERNAME,
          pass: process.env.SENDGRID_PASSWORD,
        },
      });
    }

    return nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: process.env.EMAIL_PORT,
      auth: {
        user: "ff759396bd7c8b",
        //process.env.EMAIL_USERNAME,
        pass: "278d2ab93a55d0"
        //process.env.EMAIL_PASSWORD,
      },
    });
  }

  /**
   * Core method to send emails using Pug templates
   * Renders template, creates email options, and sends the email
   * @param {string} template - Name of the Pug template file (without extension)
   * @param {string} subject - Email subject line
   */

  async send(template, subject) {
    //Send the actual email
    //1) Render html for email based on pug template.
    const html = pug.renderFile(`${__dirname}/../views/email/${template}.pug`, {
      firstName: this.firstName,
      url: this.url,
      token: this.token,
      subject,
    });

    //2) Define the email options
    const mailOptions = {
      from: this.from,
      to: this.to,
      subject,
      html,
      text: htmlToText(html),
    };

    //Create Transport and send email
    await this.newTransport().sendMail(mailOptions);
  }

  async sendWelcome() {
    await this.send("welcome", "Welcome to the Staplelink Solutions Family!");
  }

  async sendPasswordReset() {
    await this.send(
      "passwordReset",
      "Your Password resetToken(valid for only 10 minutes)"
    );
  }
};
