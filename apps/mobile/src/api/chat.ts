import { chatRequestSchema, chatResponseSchema, type ChatRequest, type ChatResponse } from "@expense/shared";
import { apiRequest } from "./client";

/**
 * POST /api/chat — "Ask your data". The body is validated before sending and
 * the reply with the shared zod schemas. Throws the client's ApiError /
 * AuthError on failure; map them with `describeChatError` (features/ask).
 */
export async function askChat(req: ChatRequest): Promise<ChatResponse> {
  const body = chatRequestSchema.parse(req);
  return chatResponseSchema.parse(await apiRequest("POST", "/api/chat", body));
}
