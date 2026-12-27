const { handleOptions, requireMethod, parseJsonBody } = require('../_lib/http');

const DEEPSEEK_API_URL = 'https://api.deepseek.com/v1/chat/completions';

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'POST')) return;

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'AI service not configured',
      message: 'Set DEEPSEEK_API_KEY in Vercel Environment Variables.',
    });
  }

  try {
    const body = await parseJsonBody(req);
    const foodName = (body.foodName || body.name || '').toString().trim();

    if (!foodName) {
      return res.status(400).json({ error: 'foodName is required' });
    }

    const response = await fetch(DEEPSEEK_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [
          {
            role: 'user',
            content: `Given a food name, return approximate nutrition facts per 100 grams in strict JSON format with keys: food, calories, protein_g, carbs_g, fat_g. Only return valid JSON without any markdown formatting. Food: ${foodName}`,
          },
        ],
        temperature: 0.1,
        max_tokens: 200,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('DeepSeek nutrition API error:', response.status, errText);
      return res.status(502).json({ error: `AI request failed with status ${response.status}` });
    }

    const data = await response.json();
    const rawContent = ((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '').trim();
    const cleaned = rawContent
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/, '')
      .replace(/\s*```$/, '')
      .trim();

    const nutritionData = JSON.parse(cleaned);
    return res.status(200).json({
      food: nutritionData.food || foodName,
      calories: Number(nutritionData.calories) || 0,
      protein_g: Number(nutritionData.protein_g) || 0,
      carbs_g: Number(nutritionData.carbs_g) || 0,
      fat_g: Number(nutritionData.fat_g) || 0,
    });
  } catch (error) {
    console.error('Error fetching nutrition data:', error);
    return res.status(500).json({ error: 'Failed to fetch nutrition data' });
  }
};
