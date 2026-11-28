module.exports = {
  uiPort: process.env.PORT || 1880,
  uiHost: "0.0.0.0",
  flowFile: "flows.json",
  functionGlobalContext: {
    whatsapp: {
      "tagly-wa": {
        token: process.env.WA_SYSTEM_USER_TOKEN,
        phoneNumberId: process.env.WA_SHARED_PHONE_NUMBER_ID,
        businessAccountId: process.env.WA_SHARED_BUSINESS_ACCOUNT_ID,
        verifyToken: process.env.WA_VERIFY_TOKEN,
        // RedBot's WhatsApp factory reads the snake_case keys.
        verify_token: process.env.WA_VERIFY_TOKEN,
        appSecret: process.env.META_APP_SECRET,
        app_secret: process.env.META_APP_SECRET,
        multiWebHook: false,
        debug: false,
      },
    },
  },
};
