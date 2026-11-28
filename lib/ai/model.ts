import { createDeepSeek } from "@ai-sdk/deepseek";

const deepseek = createDeepSeek({
  apiKey: process.env.DEEPSEEK_API_KEY,
});

export const MODEL_ID = "deepseek-chat";

export const chatModel = () => deepseek(MODEL_ID);

// Customer chat and the dashboard assistant both use DeepSeek.
export const ASSISTANT_MODEL_ID = "deepseek-chat";

export const assistantModel = () => deepseek(ASSISTANT_MODEL_ID);
