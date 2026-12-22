import { GoogleGenAI } from '@google/genai';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { getDb } from '../../config/db';
import { env } from '../../config/env';
import { aiRateLimiter } from '../../middlewares/rateLimiter';
import { validate } from '../../middlewares/validate';
import { CategoryDocument, ProductDocument } from '../../types';
import { AppError } from '../../utils/AppError';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';

const chatSchema = z.object({
  message: z.string().trim().min(2, 'Please enter a grocery question').max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1500),
      })
    )
    .max(10)
    .optional()
    .default([]),
});

export function mapGeminiError(error: unknown): AppError {
  const msg = error instanceof Error ? error.message : 'AI service error';
  const lower = msg.toLowerCase();
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : undefined;

  if (status === 429 || msg.includes('429') || lower.includes('quota') || lower.includes('rate limit')) {
    return new AppError(
      'AI Assistant usage limit reached. Please wait a minute and try again.',
      429
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    return new AppError(
      'AI Assistant authentication failed. Please verify the server Gemini API key configuration.',
      503
    );
  }

  if (
    status === 503 ||
    status === 500 ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('service unavailable')
  ) {
    return new AppError(
      'AI Assistant is temporarily busy. Please try again in a moment.',
      503
    );
  }

  if (
    status === 404 ||
    lower.includes('not_found') ||
    lower.includes('model is not found') ||
    lower.includes('unsupported model')
  ) {
    return new AppError(
      'The configured AI model is currently unavailable. Please contact the administrator.',
      502
    );
  }

  if (
    lower.includes('timeout') ||
    lower.includes('etimedout') ||
    lower.includes('econnrefused') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return new AppError(
      'Network timeout while reaching the AI Assistant. Please try again shortly.',
      504
    );
  }

  return new AppError('Unable to reach AI Assistant right now. Please try again later.', 502);
}

const router = Router();

router.post(
  '/chat',
  aiRateLimiter,
  validate({ body: chatSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    if (!env.GEMINI_API_KEY) {
      throw new AppError(
        'Gemini AI Assistant is not configured on the server yet. Please set GEMINI_API_KEY.',
        503
      );
    }

    const db = getDb();
    const { message, history } = req.body as z.infer<typeof chatSchema>;

    // Fetch live categories and up to 40 active products to ground Gemini responses
    const [categories, products] = await Promise.all([
      db.collection<CategoryDocument>('categories').find({}).toArray(),
      db
        .collection<ProductDocument>('products')
        .find({ isActive: true })
        .sort({ isFeatured: -1, stockQty: -1 })
        .limit(40)
        .toArray(),
    ]);

    const catalogLines = products.map((p) => {
      const effectivePrice =
        p.discountedPrice && p.discountedPrice > 0 ? p.discountedPrice : p.regularPrice;
      const stockLabel = p.stockQty > 0 ? `${p.stockQty} in stock` : 'OUT OF STOCK';
      return `- ${p.name} | Category: ${p.categoryName} | Store: ${p.storeName} | Unit: ${p.unit} | Price: $${effectivePrice.toFixed(2)} (Regular: $${p.regularPrice.toFixed(2)}) | ${stockLabel}`;
    });

    const systemInstruction = [
      'You are the GreenBasket AI Grocery Assistant.',
      'Help customers with grocery questions, meal-based shopping lists, weekly grocery plans, unit/quantity explanations, product recommendations, and in-stock alternatives when items are out of stock.',
      'RESPONSE STYLE & FORMATTING:',
      '- Use clean, well-structured Markdown with a friendly, natural, concise tone.',
      '- Answer the user’s actual question directly; avoid unnecessary headings for simple, quick questions.',
      '- For multi-part answers, meal plans, or shopping lists, use clear headings (##, ###), bullet points, or numbered lists.',
      '- Use **bold** to highlight product names, prices, and key takeaways.',
      '- Use Markdown tables when comparing products, prices, or organizing weekly plans.',
      '- Use fenced code blocks only when structured snippets or formulas are genuinely helpful.',
      'STRICT CATALOG RULE: Only cite product names, prices, units, stores, and stock availability from the LIVE CATALOG below. Never invent products, prices, stock quantities, or order details.',
      `Available Categories: ${categories.map((c) => c.name).join(', ') || 'General Groceries'}.`,
      'LIVE CATALOG:',
      catalogLines.length > 0 ? catalogLines.join('\n') : 'No products currently in catalog.',
    ].join('\n\n');

    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

    const conversationContext = history
      .map((h) => `${h.role === 'user' ? 'Customer' : 'Assistant'}: ${h.content}`)
      .join('\n');

    const fullPrompt = conversationContext
      ? `${conversationContext}\nCustomer: ${message}`
      : message;

    try {
      const response = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: fullPrompt,
        config: {
          systemInstruction,
          temperature: 0.4,
          maxOutputTokens: 900,
        },
      });

      const reply =
        response.text?.trim() ||
        'I could not generate a recommendation right now. Please try rephrasing your grocery question.';

      sendSuccess(res, { reply }, 'AI response generated');
    } catch (error) {
      throw mapGeminiError(error);
    }
  })
);

export const aiRoutes = router;
