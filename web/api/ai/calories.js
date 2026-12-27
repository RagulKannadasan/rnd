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
    const workoutName = (body.workoutName || body.name || '').toString().trim();
    const workoutType = (body.workoutType || body.type || 'general').toString().trim();
    const duration = Number(body.duration);
    const age = Number(body.age) || 30;
    const weight = Number(body.weight) || 70;
    const height = Number(body.height) || 170;
    const gender = (body.gender || 'male').toString().trim();

    if (!workoutName || !Number.isFinite(duration) || duration <= 0) {
      return res.status(400).json({ error: 'workoutName and valid duration are required' });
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
            content: `Calculate approximate calories burned for a ${age}-year-old ${gender} weighing ${weight}kg and ${height}cm tall doing ${workoutName} (${workoutType}) for ${duration} minutes. Return only a number representing total calories burned.`,
          },
        ],
        temperature: 0.3,
        max_tokens: 50,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('DeepSeek calories API error:', response.status, errText);
      return res.status(502).json({ error: `AI request failed with status ${response.status}` });
    }

    const data = await response.json();
    const content = ((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '').trim();
    const match = content.match(/\d+/);
    const calories = match ? parseInt(match[0], 10) : 0;

    return res.status(200).json({ calories });
  } catch (error) {
    console.error('Error calculating calories:', error);
    return res.status(500).json({ error: 'Failed to calculate calories' });
  }
};
